# Cutover: PC → Mac

Moving the deployment from the home PC to the Mac, in three phases: run the Mac
on a fresh database today, merge the PC's data in once the PC is reachable, then
make the Mac the permanent deployment.

Written 2026-12-21, when phase 1 was done.

## What does and doesn't travel with the repo

Nothing stateful does. Git carries code only.

| Thing | Where it lives | In the repo? |
| --- | --- | --- |
| Jobs, companies, settings | `pgdata` volume | no |
| Tailscale node identity | `tsstate` volume | no |
| Nightly dumps | `./backups` on the PC (`.env` sets no `BACKUP_DIR`) | no |
| Secrets | `.env` | no (`.gitignore`) |

A fresh `docker compose up` gets an empty database. The app applies its
migrations on first start, so it runs — it just has no history.

## Why the merge is safe

Jobs and their source rows are keyed by natural, deterministic keys, so the same
listing has the same primary key on both machines:

- `jobs.id` is `` `${adapter.idPrefix}:${sourceJobId}` `` (`core/src/sources/registry.ts`),
  e.g. `gh:5`
- `job_sources` is keyed on `(source, source_job_id)`
- `companies.normalized_name` has a unique index

The exception, and the reason not to merge the two databases row by row:
`companies.id` is `uuid().defaultRandom()`. The same company has a different UUID
on each machine, and `jobs.company_id` and `source_state.company_id` point at it.

So the PC's dump is authoritative. Restore it whole and replay only the thing
that can't be re-polled: which jobs you marked. Job rows come back on the next
poll under the same IDs.

Lost in the restore, and worth noting down by hand before it:

- **Manual tier edits** (`tier_source = 'manual'`) made on the Mac. The restore
  overwrites them, and nothing re-derives them.
- Companies auto-added on the Mac. These come back on their own
  ("Add companies automatically", on by default), as do open suggestions.

## Phase 1 — run on the Mac today (done)

The dev stack, not `docker-compose.yml`. Running the production compose would
mint a second Tailscale node: `hostname: jobvr` is still claimed by the PC, so
the new node becomes `jobvr-1` and every push link keeps pointing at the PC.
Both instances would also poll the boards and push to the same ntfy topic.

```sh
docker compose -f docker-compose.dev.yml down -v   # only to start clean
pnpm db:up
pnpm seed
pnpm app:up    # API, web and scheduler in Docker, :3000
```

`.env` keeps `SCHEDULER_ENABLED=false`, so `pnpm dev` doesn't hit real job boards;
the app container turns the scheduler on itself. **Stop it at the end of phase 3**
(`pnpm db:down`), or it keeps polling alongside the real deployment.

### Why today's backlog doesn't spam you

Nothing to configure — it falls out of the baseline mechanism. On the first poll
of a board there is no `source_state` row, so `baselineActive` is true
(`core/src/poll/process.ts`) and every listing is inserted with `baseline: true`.
`core/src/notify.ts` only pushes jobs where `baseline = false`.

The backlog is therefore browsable in the feed and silent. Anything posted after
the baseline poll arrives as `baseline: false` and notifies.

First run on 2026-12-21 seeded 271 companies (166 tracked) and baselined 220 jobs
across 161 boards.

## Phase 2 — merge the PC's data

### 1. Export the Mac's decisions, before touching anything

Writes a plain SQL file of every job you marked. Idempotent, so it can be run
more than once.

```sh
docker compose -f docker-compose.dev.yml exec -T postgres psql -U jobvr -d jobvr -At -c \
  "SELECT format('UPDATE jobs SET state=%L, applied_at=%L WHERE id=%L;', state, applied_at, id)
   FROM jobs WHERE state <> 'new'" > replay.sql
```

### 2. Take a fresh dump on the PC

```sh
docker compose run --rm backup --once
```

It lands in `BACKUP_DIR`, which `.env` doesn't set — so `./backups` on the PC.
Copy it to the Mac.

### 3. Restore onto the Mac

With the app stopped, so nothing writes mid-restore.

Same command the README documents, pointed at the dev compose file:

```sh
docker stop jobvr-dev-app
docker compose -f docker-compose.dev.yml exec -T postgres \
  pg_restore -U jobvr -d jobvr --clean --if-exists < jobvr-YYYY-MM-DD-HHMM.dump
docker start jobvr-dev-app
```

The dev database's password is `jobvr` (hardcoded in `docker-compose.dev.yml`),
not the PC's `POSTGRES_PASSWORD`. The dump carries no role passwords, so this
doesn't matter — both machines use the `jobvr` role.

A dump from an older version is fine: the app applies newer migrations on start.

### 4. Replay the decisions

Run `replay.sql` once now, then **again after the first poll**. The restore drops
job rows the PC never saw; the poll re-inserts them under the same IDs, and only
then do those UPDATEs match.

```sh
docker compose -f docker-compose.dev.yml exec -T postgres \
  psql -U jobvr -d jobvr < replay.sql
```

Check what landed:

```sh
docker compose -f docker-compose.dev.yml exec -T postgres psql -U jobvr -d jobvr \
  -c "SELECT state, count(*) FROM jobs GROUP BY state ORDER BY state"
```

## Phase 3 — make the Mac the real deployment

Only after phase 2 is verified.

1. **Free the hostname.** Delete the `jobvr` node in the Tailscale admin console
   and revoke its auth key, otherwise the Mac's node comes up as `jobvr-1` and
   `PUBLIC_URL` breaks. The PC's identity lives in its `tsstate` volume; removing
   the node is what releases the name.
2. **Stop the PC stack** so it can't poll or push: `docker compose down` there.
3. **Write a production `.env` on the Mac** — `POSTGRES_PASSWORD` (letters and
   digits only; compose interpolates it into `DATABASE_URL` unescaped), a new
   `TS_AUTHKEY`, `NTFY_URL`, `PUBLIC_URL`, and a `BACKUP_DIR` pointing at a synced
   folder so a dead disk doesn't take the dumps with it.
4. **Bring up the production stack**, then restore the dump into the new `pgdata`
   volume the same way as phase 2 — `docker-compose.dev.yml` and
   `docker-compose.yml` use *separate* volumes, so phase 2's data does not carry
   over on its own.

   ```sh
   docker compose up -d --build
   ```
5. **Stop the dev app and database**: `pnpm db:down`.

`docker-compose.yml` publishes nothing on the host, and its comments assume
Docker Desktop on Windows. The backup service's `date -d` runs inside the
`postgres:18` container (Debian), so it is unaffected by the host OS — but
confirm the first nightly dump actually appears before trusting it.
