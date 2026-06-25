# Repro: `medusaIntegrationTestRunner` template-restore data corruption (Medusa 2.17.0)

Minimal reproduction of a **test-runner reset race**: `medusaIntegrationTestRunner`'s `afterEach` waits for workflows with `waitWorkflowExecutions`, but that wait returns *before* event-triggered background workflows finish. On 2.17.0 the per-test database reset happens in the **next** test's `beforeEach` by dropping and recreating the DB from a template — so a straggler workflow writes its rows into the freshly-restored database, and a test that assumes a clean DB intermittently sees leaked data (data corruption). It can also surface as a failed restore or a terminated workflow connection.

> **Branch:** `v2.17.0` (template-restore reset). The pre-2.17 behavior — where the same race instead produced a `TRUNCATE`/`SELECT` deadlock at teardown — is on branch **`v2.16.0`**.
>
> **Related issue:** <!-- ISSUE_URL placeholder -->

## What it reproduces

The runner's `afterEach` only does `await waitWorkflowExecutions(...)` (no reset). The reset moved into `beforeEach`, which runs `DROP DATABASE` + `CREATE DATABASE ... WITH TEMPLATE` and force-terminates connections (`pg_terminate_backend`/`pg_cancel_backend`). `waitWorkflowExecutions` is a single-shot, exit-on-first-zero poll, so when an event-triggered workflow is still pending (its `workflow_execution` row not yet inserted), the wait returns and the next `beforeEach` restore races it. Depending on timing you get:

- **Data corruption (asserted here):** the straggler creates a product *after* the restore, so the next test sees a non-empty catalog.
- **Restore failure:** the straggler keeps the DB busy, the drop fails with `... is being accessed by other users`, and `beforeEach` throws — failing the next test for an unrelated reason.
- **Connection-termination error:** the straggler's query is killed mid-flight (`terminating connection due to administrator command`).

## How it works

- `POST /trigger-emit` runs `emitPaymentCapturedWorkflow`, which emits `payment.captured` (`src/api/trigger-emit/route.ts`, `src/workflows/emit-payment-captured.ts`).
- Three subscribers (`src/subscribers/payment-captured-{1,2,3}.ts`) each run `cascadeSideEffectWorkflow` fire-and-forget.
- `cascadeSideEffectWorkflow` (`src/workflows/cascade-side-effect.ts`) creates a product with 2 options × 4 variants via `createProductsWorkflow` and runs a `useQueryGraphStep` read — real, multi-table DB work that keeps the straggler busy.
- The spec (`integration-tests/http/teardown-deadlock.spec.ts`) alternates a `trigger #N` test (hits the route) with a `clean #N` test asserting the product count is `0` after the `beforeEach` restore.

## Prerequisites

- Node.js >= 20
- Yarn
- A reachable PostgreSQL (14+). The runner creates/drops databases and copies templates, and it force-terminates backends, so use a **superuser** (the example below uses `postgres`), which satisfies `CREATEDB`, ownership for `ALTER DATABASE ... ALLOW_CONNECTIONS`, and `pg_terminate_backend`/`pg_cancel_backend`.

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

A `clean #N` test fails because a straggler cascade workflow leaked a product into the restored database:

```
● test-runner reset race repro › clean #7: database starts empty after restore
  expect(received).toEqual(expected)
  Expected: 0
  Received: 1
```

You may instead see a restore failure thrown from the next test's `beforeEach`:

```
Error restoring database from template:
database "medusa-medusa-repro-deadlock-integration-1" is being accessed by other users
```

or a terminated background-workflow connection (`terminating connection due to administrator command`, `canceling statement due to user request`) in the logs — all the same root cause.

### Confirm it is the cascade

Comment out the `src/subscribers/payment-captured-*.ts` files (so `payment.captured` has no subscribers) and re-run: the failures disappear. Re-enable them to restore the failure.

## Amplifying the race

- Increase the number of subscriber files and/or the iteration count in the spec.
- Make `cascadeSideEffectWorkflow` do more DB work (more products/variants, more graph reads, additional `*.runAsStep` workflows) so the straggler is busy across the `beforeEach` restore window.

## Key files

- `integration-tests/http/teardown-deadlock.spec.ts` — the failing suite.
- `src/api/trigger-emit/route.ts` — endpoint that emits `payment.captured`.
- `src/workflows/emit-payment-captured.ts` — emits the event.
- `src/workflows/cascade-side-effect.ts` — the background workflow that writes to the DB.
- `src/subscribers/payment-captured-{1,2,3}.ts` — fan-out subscribers.
