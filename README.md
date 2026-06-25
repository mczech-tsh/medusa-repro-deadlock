# Repro: `medusaIntegrationTestRunner` `TRUNCATE`/`SELECT` deadlock (Medusa 2.16.0)

Minimal reproduction of a **test-runner teardown deadlock**: `medusaIntegrationTestRunner`'s `afterEach` waits for workflows with `waitWorkflowExecutions` and then truncates the schema — but that wait returns *before* event-triggered background workflows finish. A straggler workflow's reads/writes then race the teardown `TRUNCATE`, and PostgreSQL aborts one side with a deadlock between `TRUNCATE` and `SELECT`.

> **Branch:** `v2.16.0` (`afterEach` `TRUNCATE` reset). On 2.17.0 the reset was rewritten to drop/recreate the DB from a template in `beforeEach`; the *same* underlying race then surfaces as **data corruption** instead of a deadlock — see branch **`v2.17.0`**.
>
> **Related issue:** <!-- ISSUE_URL placeholder -->

## What it reproduces

On 2.16.0 the runner's `afterEach` is:

```ts
await waitWorkflowExecutions(this.globalContainer)
await this.dbUtils.teardown({ schema }) // TRUNCATE <all tables>
```

`waitWorkflowExecutions` is a single-shot, exit-on-first-zero poll, so when an event-triggered workflow is still pending (its `workflow_execution` row not yet inserted), the wait returns and `TRUNCATE` starts. `TRUNCATE` takes `ACCESS EXCLUSIVE` on every table while the straggler workflow holds/acquires locks in a different order → deadlock:

```
deadlock detected
... while executing TRUNCATE ...  /  ... while executing SELECT ...
```

## How it works

- `POST /trigger-emit` runs `emitPaymentCapturedWorkflow`, which emits `payment.captured` (`src/api/trigger-emit/route.ts`, `src/workflows/emit-payment-captured.ts`).
- Three subscribers (`src/subscribers/payment-captured-{1,2,3}.ts`) each run `cascadeSideEffectWorkflow` fire-and-forget.
- `cascadeSideEffectWorkflow` (`src/workflows/cascade-side-effect.ts`) creates a product (with options/variants) via `createProductsWorkflow` — writing across several related tables.
- The spec (`integration-tests/http/teardown-deadlock.spec.ts`) hits the route in a loop and asserts only on the response; the deadlock is thrown by the runner's teardown, not by the assertions.

## Prerequisites

- Node.js >= 20
- Yarn
- A reachable PostgreSQL (14+). The runner creates/drops databases (via `pg-god`) and truncates the schema, so use a user with `CREATEDB`; the example below uses the `postgres` superuser.

### Start PostgreSQL with Docker

```bash
docker run --name medusa-repro-pg \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=postgres \
  -p 5432:5432 \
  -d postgres:16
```

### Environment

The repo ships an `.env.test` matching the Docker command above:

```bash
DB_HOST=localhost
DB_USERNAME=postgres
DB_PASSWORD=postgres
# DB_PORT defaults to 5432
DATABASE_URL=postgres://postgres:postgres@localhost/medusa-medusa-repro-deadlock
```

Notes:
- The test runner derives its own per-Jest-worker database name and overrides `DATABASE_URL`; you only need PostgreSQL reachable at `localhost:5432` with `postgres`/`postgres`.
- `REDIS_URL` is present but unused — no Redis modules are configured, so the default **in-memory** event bus and workflow engine are used.

## Run it

```bash
yarn install
yarn test:integration:http
```

The failure is non-deterministic; run it a few times:

```bash
for i in $(seq 1 10); do
  yarn test:integration:http || { echo "FAILED on run $i"; break; }
done
```

## Expected (intermittent) failure

A teardown deadlock between `TRUNCATE` and a concurrent `SELECT`:

```
Error during database teardown: deadlock detected
DETAIL: Process A waits for AccessExclusiveLock on relation X ...; blocked by process B.
        Process B waits for AccessShareLock on relation Y ...; blocked by process A.
... while executing TRUNCATE ...  /  ... while executing SELECT ...
```

### Confirm it is the cascade

Comment out the `src/subscribers/payment-captured-*.ts` files (so `payment.captured` has no subscribers) and re-run: the deadlock disappears. Re-enable them to restore the failure.

## Amplifying the race

- Increase the number of subscriber files and/or the iteration count in the spec.
- Make `cascadeSideEffectWorkflow` do more DB work (more products/variants, more `*.runAsStep` workflows) so the straggler holds locks across more tables for longer.

## Key files

- `integration-tests/http/teardown-deadlock.spec.ts` — the failing suite.
- `src/api/trigger-emit/route.ts` — endpoint that emits `payment.captured`.
- `src/workflows/emit-payment-captured.ts` — emits the event.
- `src/workflows/cascade-side-effect.ts` — the background workflow that writes to the DB.
- `src/subscribers/payment-captured-{1,2,3}.ts` — fan-out subscribers.
