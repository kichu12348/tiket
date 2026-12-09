# Sweep cron worker

Every 15 minutes this Worker calls `POST /api/internal/sweep` on the backend.
The backend answers `202` at once and does one catch-up pass: webhooks that were
never processed, refunds with an unknown outcome, payments whose webhook never
arrived, and expired holds. Nothing on the backend polls on its own.

The schedule is declared in `cloudflare.config.ts` (`triggers.scheduled`), and
the request is made in `src/sweep.ts`.

## Local development

`.dev.vars` already holds development values (it is gitignored; copy
`.dev.vars.example` if it is missing):

| Name          | Dev value                                  |
| ------------- | ------------------------------------------ |
| `SWEEP_URL`   | `http://127.0.0.1:5000/api/internal/sweep` |
| `CRON_SECRET` | `dev-cron-secret-change-me`                |

The same `CRON_SECRET` is in `tiket-backend/.env`. Start the backend
(`bun run dev:api`), then the worker (`bun run dev:worker`).

## Production

1. Pick a long random value for `CRON_SECRET`.
2. Set it in the backend's environment, and as a secret on the Worker.
3. Set `SWEEP_URL` on the Worker to the deployed backend route.
4. `bun run deploy`

Both `SWEEP_URL` and `CRON_SECRET` are declared with `bindings.secret()`. To set
them, use `cf cli search "set worker secret"` to find the command in your `cf`
version.

## What the backend answers

| Status | Meaning                                         |
| ------ | ----------------------------------------------- |
| 202    | Sweep started                                   |
| 401    | Wrong or missing secret                         |
| 409    | A sweep is already running (treated as success) |
| 503    | `CRON_SECRET` is not set on the backend         |

## Workers free plan limits

100,000 requests a day, 5 cron triggers per account, 10 ms of CPU per run (time
spent waiting on `fetch` does not count). This Worker makes one request per run.
