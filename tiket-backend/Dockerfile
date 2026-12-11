# Build context is the repository root (see .github/workflows/deploy-backend.yml)
# so the backend can use the shared workspace packages in packages/.
FROM oven/bun:1-debian AS builder
WORKDIR /app
COPY package.json bun.lock ./
COPY tiket-backend/package.json tiket-backend/package.json
COPY tiket-frontend/package.json tiket-frontend/package.json
COPY worker/package.json worker/package.json
COPY packages/email-compiler/package.json packages/email-compiler/package.json
# No --production: src/app.ts imports pino-pretty, which is a devDependency.
# Only the final compiled binary is copied into the runtime image.
RUN bun install --frozen-lockfile --filter tiket-backend --filter @tiket/email-compiler
COPY tiket-backend tiket-backend
COPY packages packages
WORKDIR /app/tiket-backend
RUN bun build --compile --minify --sourcemap ./src/index.ts --outfile server

FROM gcr.io/distroless/base-debian12:nonroot
WORKDIR /app
COPY --from=builder /app/tiket-backend/server ./server
ENV NODE_ENV=production
EXPOSE 3000
ENTRYPOINT ["./server"]