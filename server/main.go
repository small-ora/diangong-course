// dg-sync — 低压电工课程多设备同步服务（Go + SQLite，单二进制，零运行时依赖）。
//
// 契约（SPEC v1.2 §15）：GET /api/pull?key=K、POST /api/push、OPTIONS /api/*；
// 存储 SQLite：state(k,rev,data,updated_at) + rate(k,hour,n)；原子 CAS 防并发覆盖；
// CORS 白名单、限流、64KB 请求体上限、定期清理 180 天/48 小时数据、自动每日备份。
package main

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"syscall"
	"time"

	_ "modernc.org/sqlite"
)

const (
	hourMS = int64(3600000)
	dayMS  = int64(86400000)
)

var keyRe = regexp.MustCompile(`^[A-Z2-7]{10}$`)

type config struct {
	listenAddr         string
	dbPath             string
	allowedOrigins     map[string]bool
	rateLimit          int
	stateRetentionDays int
	rateRetentionHours int
	maxBody            int64
	backupDir          string
	backupKeep         int
}

func envStr(name, def string) string {
	if v := strings.TrimSpace(os.Getenv(name)); v != "" {
		return v
	}
	return def
}

func envInt(name string, def int) int {
	if v := strings.TrimSpace(os.Getenv(name)); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 {
			return n
		}
	}
	return def
}

func loadConfig() *config {
	origins := map[string]bool{}
	for _, o := range strings.Split(envStr("ALLOWED_ORIGINS", "https://diangong.zhencheng.win"), ",") {
		o = strings.ToLower(strings.TrimSpace(o))
		if o != "" {
			origins[strings.TrimRight(o, "/")] = true
		}
	}
	return &config{
		listenAddr:         envStr("LISTEN_ADDR", ":8787"),
		dbPath:             envStr("DB_PATH", "/data/sync.db"),
		allowedOrigins:     origins,
		rateLimit:          envInt("RATE_LIMIT", 120),
		stateRetentionDays: envInt("STATE_RETENTION_DAYS", 180),
		rateRetentionHours: envInt("RATE_RETENTION_HOURS", 48),
		maxBody:            int64(envInt("MAX_BODY_BYTES", 65536)),
		backupDir:          strings.TrimSpace(os.Getenv("BACKUP_DIR")),
		backupKeep:         envInt("BACKUP_KEEP", 14),
	}
}

/* ============================================================
 * SQLite 存储
 * ============================================================ */

type store struct {
	db *sql.DB
}

func openStore(path string) (*store, error) {
	if dir := filepath.Dir(path); dir != "." && dir != "" {
		if err := os.MkdirAll(dir, 0o750); err != nil {
			return nil, fmt.Errorf("mkdir %s: %w", dir, err)
		}
	}
	db, err := sql.Open("sqlite", path)
	if err != nil {
		return nil, err
	}
	// 单连接：进程内写入天然串行，CAS 事务不会被并发穿透。
	db.SetMaxOpenConns(1)
	db.SetMaxIdleConns(1)
	for _, stmt := range []string{
		"PRAGMA busy_timeout = 5000",
		"PRAGMA journal_mode = WAL",
		"PRAGMA synchronous = NORMAL",
		"CREATE TABLE IF NOT EXISTS state (k TEXT PRIMARY KEY, rev INTEGER NOT NULL, data TEXT NOT NULL, updated_at INTEGER NOT NULL)",
		"CREATE TABLE IF NOT EXISTS rate (k TEXT NOT NULL, hour INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (k, hour))",
	} {
		if _, err := db.Exec(stmt); err != nil {
			db.Close()
			return nil, fmt.Errorf("init %q: %w", stmt, err)
		}
	}
	return &store{db: db}, nil
}

func (s *store) Close() error { return s.db.Close() }

// pull：无记录返回 found=false；记录损坏返回 error（按 500 db_error 处理，不覆盖坏数据）。
func (s *store) pull(key string) (rev int64, data []byte, updatedAt int64, found bool, err error) {
	var raw string
	err = s.db.QueryRow("SELECT rev, data, updated_at FROM state WHERE k = ?", key).Scan(&rev, &raw, &updatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, nil, 0, false, nil
	}
	if err != nil {
		return 0, nil, 0, false, err
	}
	d := []byte(raw)
	if len(d) == 0 || d[0] != '{' || !json.Valid(d) {
		return 0, nil, 0, false, errors.New("corrupt state row")
	}
	return rev, d, updatedAt, true, nil
}

// push：原子 CAS。返回 (新 rev, 冲突标志, 服务端当前 rev, 服务端当前 data)。
// - 无记录：baseRev==0 → 插入 rev=1；baseRev>0 → 冲突 rev=0/data=null（不写）。
// - 有记录：baseRev==当前 rev → UPDATE ... WHERE rev=baseRev（changes=1）→ rev+1；
//   否则（含 UPDATE 0 行）→ 冲突并回传当前行。
func (s *store) push(key string, baseRev int64, data []byte, now int64) (rev int64, conflict bool, curRev int64, curData []byte, err error) {
	tx, err := s.db.Begin()
	if err != nil {
		return 0, false, 0, nil, err
	}
	defer tx.Rollback()

	var r int64
	var raw string
	scanErr := tx.QueryRow("SELECT rev, data FROM state WHERE k = ?", key).Scan(&r, &raw)
	switch {
	case errors.Is(scanErr, sql.ErrNoRows):
		if baseRev != 0 {
			return 0, true, 0, nil, nil
		}
		if _, err := tx.Exec("INSERT INTO state(k, rev, data, updated_at) VALUES(?, 1, ?, ?)", key, string(data), now); err != nil {
			return 0, false, 0, nil, err
		}
		if err := tx.Commit(); err != nil {
			return 0, false, 0, nil, err
		}
		return 1, false, 0, nil, nil
	case scanErr != nil:
		return 0, false, 0, nil, scanErr
	}

	cur := []byte(raw)
	if baseRev != r {
		return 0, true, r, cur, nil
	}
	res, err := tx.Exec("UPDATE state SET rev = rev + 1, data = ?, updated_at = ? WHERE k = ? AND rev = ?", string(data), now, key, r)
	if err != nil {
		return 0, false, 0, nil, err
	}
	if n, _ := res.RowsAffected(); n != 1 {
		// 理论上不会发生（单连接串行）；保守按冲突回读当前行。
		var r2 int64
		var d2 string
		if e := tx.QueryRow("SELECT rev, data FROM state WHERE k = ?", key).Scan(&r2, &d2); e != nil {
			return 0, false, 0, nil, e
		}
		return 0, true, r2, []byte(d2), nil
	}
	if err := tx.Commit(); err != nil {
		return 0, false, 0, nil, err
	}
	return r + 1, false, 0, nil, nil
}

// hitRate：原子自增并返回当前小时计数。
func (s *store) hitRate(key string, hour int64) (int, error) {
	tx, err := s.db.Begin()
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	var n int
	err = tx.QueryRow("SELECT n FROM rate WHERE k = ? AND hour = ?", key, hour).Scan(&n)
	switch {
	case errors.Is(err, sql.ErrNoRows):
		n = 1
		if _, err := tx.Exec("INSERT INTO rate(k, hour, n) VALUES(?, ?, 1)", key, hour); err != nil {
			return 0, err
		}
	case err != nil:
		return 0, err
	default:
		n++
		if _, err := tx.Exec("UPDATE rate SET n = ? WHERE k = ? AND hour = ?", n, key, hour); err != nil {
			return 0, err
		}
	}
	if err := tx.Commit(); err != nil {
		return 0, err
	}
	return n, nil
}

func (s *store) cleanup(now int64, stateRetentionDays, rateRetentionHours int) (stateDel, rateDel int64, err error) {
	tx, err := s.db.Begin()
	if err != nil {
		return 0, 0, err
	}
	defer tx.Rollback()
	stateCutoff := now - int64(stateRetentionDays)*dayMS
	rateCutoff := now/hourMS - int64(rateRetentionHours)
	r1, err := tx.Exec("DELETE FROM state WHERE updated_at < ?", stateCutoff)
	if err != nil {
		return 0, 0, err
	}
	r2, err := tx.Exec("DELETE FROM rate WHERE hour < ?", rateCutoff)
	if err != nil {
		return 0, 0, err
	}
	if err := tx.Commit(); err != nil {
		return 0, 0, err
	}
	a, _ := r1.RowsAffected()
	b, _ := r2.RowsAffected()
	return a, b, nil
}

/* ============================================================
 * HTTP 服务
 * ============================================================ */

type server struct {
	cfg   *config
	store *store
}

type pullOK struct {
	Ok        bool            `json:"ok"`
	Rev       int64           `json:"rev"`
	Data      json.RawMessage `json:"data"`
	UpdatedAt int64           `json:"updatedAt"`
}
type pushOK struct {
	Ok  bool  `json:"ok"`
	Rev int64 `json:"rev"`
}
type conflictResp struct {
	Ok       bool            `json:"ok"`
	Conflict bool            `json:"conflict"`
	Rev      int64           `json:"rev"`
	Data     json.RawMessage `json:"data"`
}
type errResp struct {
	Ok    bool   `json:"ok"`
	Error string `json:"error"`
}

func (s *server) writeJSON(w http.ResponseWriter, status int, v any) {
	b, err := json.Marshal(v)
	if err != nil {
		b = []byte(`{"ok":false,"error":"internal"}`)
		status = 500
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_, _ = w.Write(b)
}

func (s *server) writeErr(w http.ResponseWriter, status int, code string) {
	s.writeJSON(w, status, errResp{Ok: false, Error: code})
}

func validKey(k string) bool { return len(k) == 10 && keyRe.MatchString(k) }

func normalizeOrigin(o string) string {
	o = strings.ToLower(strings.TrimSpace(o))
	return strings.TrimRight(o, "/")
}

func (s *server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	// 公共头
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Vary", "Origin")
	origin := r.Header.Get("Origin")
	if origin != "" && s.cfg.allowedOrigins[normalizeOrigin(origin)] {
		w.Header().Set("Access-Control-Allow-Origin", origin)
	}
	// 预检：OPTIONS /api/* → 204（不耗限流）
	if r.Method == http.MethodOptions && strings.HasPrefix(r.URL.Path, "/api/") {
		w.Header().Set("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
		w.Header().Set("Access-Control-Max-Age", "86400")
		w.WriteHeader(http.StatusNoContent)
		return
	}
	switch r.URL.Path {
	case "/api/pull":
		s.handlePull(w, r)
	case "/api/push":
		s.handlePush(w, r)
	case "/healthz":
		s.handleHealth(w, r)
	default:
		s.writeErr(w, http.StatusNotFound, "not_found")
	}
}

func (s *server) allow(w http.ResponseWriter, r *http.Request, want string) bool {
	if r.Method != want {
		w.Header().Set("Allow", want+", OPTIONS")
		s.writeErr(w, http.StatusMethodNotAllowed, "method_not_allowed")
		return false
	}
	return true
}

func (s *server) rateGate(w http.ResponseWriter, r *http.Request, key string) bool {
	hour := time.Now().UnixMilli() / hourMS
	n, err := s.store.hitRate(key, hour)
	if err != nil {
		log.Printf("[dg-sync] rate db error: %v", err)
		s.writeErr(w, http.StatusInternalServerError, "db_error")
		return false
	}
	if n > s.cfg.rateLimit {
		secs := int64(3600) - time.Now().Unix()%3600
		if secs < 1 {
			secs = 1
		}
		w.Header().Set("Retry-After", strconv.FormatInt(secs, 10))
		s.writeErr(w, http.StatusTooManyRequests, "rate_limited")
		return false
	}
	return true
}

func (s *server) handlePull(w http.ResponseWriter, r *http.Request) {
	if !s.allow(w, r, http.MethodGet) {
		return
	}
	key := r.URL.Query().Get("key")
	if !validKey(key) {
		s.writeErr(w, http.StatusBadRequest, "invalid_key")
		return
	}
	if !s.rateGate(w, r, key) {
		return
	}
	rev, data, updatedAt, found, err := s.store.pull(key)
	if err != nil {
		log.Printf("[dg-sync] pull db error: %v", err)
		s.writeErr(w, http.StatusInternalServerError, "db_error")
		return
	}
	if !found {
		s.writeJSON(w, http.StatusOK, pullOK{Ok: true, Rev: 0, Data: nil, UpdatedAt: 0})
		return
	}
	s.writeJSON(w, http.StatusOK, pullOK{Ok: true, Rev: rev, Data: json.RawMessage(data), UpdatedAt: updatedAt})
}

type pushReq struct {
	key     string
	baseRev int64
	data    []byte
}

func parsePushBody(body []byte) (*pushReq, string) {
	var m map[string]json.RawMessage
	if err := json.Unmarshal(body, &m); err != nil {
		return nil, "invalid_json"
	}
	if m == nil {
		return nil, "invalid_body"
	}
	rawKey, ok := m["key"]
	if !ok {
		return nil, "invalid_key"
	}
	var key string
	if err := json.Unmarshal(rawKey, &key); err != nil || !validKey(key) {
		return nil, "invalid_key"
	}
	rawBase, ok := m["baseRev"]
	if !ok {
		return nil, "invalid_base_rev"
	}
	if bytes.Equal(bytes.TrimSpace(rawBase), []byte("null")) {
		return nil, "invalid_base_rev"
	}
	var baseRev int64
	if err := json.Unmarshal(rawBase, &baseRev); err != nil || baseRev < 0 {
		return nil, "invalid_base_rev"
	}
	rawData, ok := m["data"]
	if !ok {
		return nil, "invalid_data"
	}
	d := bytes.TrimSpace(rawData)
	if len(d) == 0 || d[0] != '{' || !json.Valid(d) {
		return nil, "invalid_data"
	}
	return &pushReq{key: key, baseRev: baseRev, data: d}, ""
}

func (s *server) handlePush(w http.ResponseWriter, r *http.Request) {
	if !s.allow(w, r, http.MethodPost) {
		return
	}
	limited := http.MaxBytesReader(w, r.Body, s.cfg.maxBody)
	body, err := io.ReadAll(limited)
	if err != nil {
		var mbe *http.MaxBytesError
		if errors.As(err, &mbe) {
			s.writeErr(w, http.StatusRequestEntityTooLarge, "payload_too_large")
			return
		}
		s.writeErr(w, http.StatusBadRequest, "invalid_body")
		return
	}
	req, code := parsePushBody(body)
	if code != "" {
		s.writeErr(w, http.StatusBadRequest, code)
		return
	}
	if !s.rateGate(w, r, req.key) {
		return
	}
	now := time.Now().UnixMilli()
	rev, conflict, curRev, curData, err := s.store.push(req.key, req.baseRev, req.data, now)
	if err != nil {
		log.Printf("[dg-sync] push db error: %v", err)
		s.writeErr(w, http.StatusInternalServerError, "db_error")
		return
	}
	if conflict {
		resp := conflictResp{Ok: false, Conflict: true, Rev: curRev}
		if len(curData) > 0 {
			resp.Data = json.RawMessage(curData)
		}
		s.writeJSON(w, http.StatusConflict, resp)
		return
	}
	s.writeJSON(w, http.StatusOK, pushOK{Ok: true, Rev: rev})
}

func (s *server) handleHealth(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.Header().Set("Allow", "GET")
		s.writeErr(w, http.StatusMethodNotAllowed, "method_not_allowed")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), time.Second)
	defer cancel()
	if err := s.store.db.PingContext(ctx); err != nil {
		s.writeErr(w, http.StatusServiceUnavailable, "db_error")
		return
	}
	s.writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

/* ============================================================
 * 清理 / 备份
 * ============================================================ */

func runCleanup(st *store, cfg *config) {
	now := time.Now().UnixMilli()
	a, b, err := st.cleanup(now, cfg.stateRetentionDays, cfg.rateRetentionHours)
	if err != nil {
		log.Printf("[dg-sync] cleanup error: %v", err)
		return
	}
	if a > 0 || b > 0 {
		log.Printf("[dg-sync] cleanup removed state=%d rate=%d", a, b)
	}
}

// backupDB：用 VACUUM INTO 生成一致性快照并做 integrity_check。
func backupDB(src, dst string) error {
	if _, err := os.Stat(src); err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(dst), 0o750); err != nil {
		return err
	}
	_ = os.Remove(dst)
	db, err := sql.Open("sqlite", src)
	if err != nil {
		return err
	}
	defer db.Close()
	db.SetMaxOpenConns(1)
	q := "VACUUM INTO '" + strings.ReplaceAll(dst, "'", "''") + "'"
	if _, err := db.Exec(q); err != nil {
		return err
	}
	chk, err := sql.Open("sqlite", dst)
	if err != nil {
		return err
	}
	defer chk.Close()
	chk.SetMaxOpenConns(1)
	var res string
	if err := chk.QueryRow("PRAGMA integrity_check").Scan(&res); err != nil {
		return err
	}
	if res != "ok" {
		return fmt.Errorf("integrity_check: %s", res)
	}
	return nil
}

func rotateBackups(dir string, keep int) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return
	}
	var names []string
	for _, e := range entries {
		if e.IsDir() {
			continue
		}
		n := e.Name()
		if strings.HasPrefix(n, "sync-") && strings.HasSuffix(n, ".db") {
			names = append(names, n)
		}
	}
	if keep < 1 {
		keep = 1
	}
	if len(names) <= keep {
		return
	}
	sort.Strings(names) // 时间戳命名，字典序=时间序
	for _, n := range names[:len(names)-keep] {
		_ = os.Remove(filepath.Join(dir, n))
	}
}

func runBackup(cfg *config) {
	if cfg.backupDir == "" {
		return
	}
	name := "sync-" + time.Now().UTC().Format("20060102-150405") + ".db"
	dst := filepath.Join(cfg.backupDir, name)
	if err := backupDB(cfg.dbPath, dst); err != nil {
		log.Printf("[dg-sync] backup error: %v", err)
		return
	}
	rotateBackups(cfg.backupDir, cfg.backupKeep)
	log.Printf("[dg-sync] backup ok: %s", name)
}

func backgroundLoop(ctx context.Context, st *store, cfg *config) {
	runCleanup(st, cfg)
	runBackup(cfg)
	lastDay := time.Now().UTC().Format("2006-01-02")
	ticker := time.NewTicker(time.Hour)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case t := <-ticker.C:
			// 每小时清理；每日 04:00 UTC 左右做一次备份（含启动时那一次）。
			runCleanup(st, cfg)
			day := t.UTC().Format("2006-01-02")
			if day != lastDay && t.UTC().Hour() >= 4 {
				runBackup(cfg)
				lastDay = day
			}
		}
	}
}

/* ============================================================
 * 子命令：health / backup / version
 * ============================================================ */

func cmdHealth() int {
	addr := envStr("LISTEN_ADDR", ":8787")
	host, port, err := net.SplitHostPort(addr)
	if err != nil {
		fmt.Fprintln(os.Stderr, "health: invalid LISTEN_ADDR:", err)
		return 1
	}
	if host == "" || host == "0.0.0.0" || host == "::" {
		host = "127.0.0.1"
	}
	url := "http://" + net.JoinHostPort(host, port) + "/healthz"
	c := &http.Client{Timeout: 2 * time.Second}
	resp, err := c.Get(url)
	if err != nil {
		return 1
	}
	defer resp.Body.Close()
	_, _ = io.Copy(io.Discard, resp.Body)
	if resp.StatusCode == http.StatusOK {
		return 0
	}
	return 1
}

func cmdBackup(args []string) int {
	if len(args) != 2 {
		fmt.Fprintln(os.Stderr, "usage: dg-sync backup <src.db> <dst.db>")
		return 2
	}
	if err := backupDB(args[0], args[1]); err != nil {
		fmt.Fprintln(os.Stderr, "backup failed:", err)
		return 1
	}
	out, _ := json.Marshal(map[string]any{"ok": true, "path": args[1]})
	fmt.Println(string(out))
	return 0
}

/* ============================================================
 * 入口
 * ============================================================ */

func main() {
	log.SetFlags(log.LstdFlags | log.LUTC)
	log.SetPrefix("[dg-sync] ")
	if len(os.Args) > 1 {
		switch os.Args[1] {
		case "health":
			os.Exit(cmdHealth())
		case "backup":
			os.Exit(cmdBackup(os.Args[2:]))
		case "version":
			fmt.Println("dg-sync 1.0")
			return
		default:
			fmt.Fprintln(os.Stderr, "usage: dg-sync [serve|health|backup <src> <dst>|version]")
			os.Exit(2)
		}
	}

	cfg := loadConfig()
	st, err := openStore(cfg.dbPath)
	if err != nil {
		log.Fatalf("open db: %v", err)
	}
	defer st.Close()

	srv := &server{cfg: cfg, store: st}
	httpSrv := &http.Server{
		Addr:              cfg.listenAddr,
		Handler:           srv,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      15 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	go backgroundLoop(ctx, st, cfg)

	errCh := make(chan error, 1)
	go func() { errCh <- httpSrv.ListenAndServe() }()
	log.Printf("listening on %s, db=%s, origins=%d, rate=%d/h", cfg.listenAddr, cfg.dbPath, len(cfg.allowedOrigins), cfg.rateLimit)

	select {
	case <-ctx.Done():
		shCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = httpSrv.Shutdown(shCtx)
	case err := <-errCh:
		if err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("serve: %v", err)
		}
	}
}
