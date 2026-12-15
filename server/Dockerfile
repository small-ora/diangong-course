# dg-sync — 最小运行镜像（静态 Go 二进制，FROM scratch）
# 构建前先在 server/ 目录产出静态二进制：
#   CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o dg-sync .
# 再：docker build -t dg-sync:1 server/
FROM scratch
COPY dg-sync /dg-sync
USER 65532:65532
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 CMD ["/dg-sync", "health"]
ENTRYPOINT ["/dg-sync"]
