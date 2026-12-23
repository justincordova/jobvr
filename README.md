# jobvr

A personal job radar for new-grad software roles. It polls the job boards of
the companies on its list (Greenhouse, Lever, Ashby, SmartRecruiters and
Workable) plus four public new-grad lists (SimplifyJobs, SpeedyApply,
Jobright, vanshb03), filters and de-duplicates the results, shows them in a web app,
and sends one bundled phone push per interval through ntfy. SmartRecruiters
boards are read for US postings only (up to 2,000 per board), and Workable
sends no ETag, so its boards are read in full every poll.

The company list looks after itself: companies the lists name are added
automatically, tiered by an optional AI rater (OpenAI, about $0.0001 a company,
at most 200 calls a day), and moved to a new board when theirs breaks.

It runs in Docker on the Mac or the PC, whichever is on, at http://localhost:3000
there and over Tailscale from the phone and other devices. The data is in a
Supabase database both share. It polls as soon as it starts, so it can be
stopped whenever it isn't needed.

- Design and behavior: [`docs/SPEC.md`](docs/SPEC.md)
- Seed companies and tiers: [`docs/SEED.md`](docs/SEED.md)

## Layout

```
core/     @jobvr/core    settings, Drizzle schema + migrations, repositories,
                         matching, freshness, dedupe, runPoll / runNotify / runCleanup,
                         company upkeep (auto-add, AI tiers, heal)
poller/   @jobvr/poller  source adapters (src/sources), seed data, scripts:
                         poll, notify, seed, discover, match-report
api/      @jobvr/api     Hono API + typed client, serves the built SPA, runs the scheduler
web/      @jobvr/web     React SPA (TanStack Router/Query, Tailwind, PWA)
deploy/                  Tailscale serve config, backup script
```

Dependencies point one way: `core` ← `poller` ← `api`. The web app only imports
the API's typed client (`@jobvr/api/client`).

## Requirements

- Node 26 (`nvm install 26 && nvm use`) and pnpm 12 (`npm i -g pnpm@12`; Node 26
  no longer bundles Corepack, so for that route `npm i -g corepack && corepack enable`)
- Docker (Postgres for development; Testcontainers for tests)

## Develop on the Mac

```sh
pnpm install
cp .env.example .env          # defaults point at the dev database
pnpm db:up                    # Postgres 18 on 127.0.0.1:5432
pnpm seed                     # insert companies from poller/data/companies.json
pnpm poll                     # one forced poll (the first one is a silent baseline)
pnpm dev                      # database, API on :3000 (migrations run on start) and web on
                              # :5173, proxying /api to :3000
```

This is a separate database from the real one ("Deploy" below). Both
use port 3000, so stop the `jobvr` project in Docker before `pnpm dev`.

The scheduler is off in development (`SCHEDULER_ENABLED=false`); use the
scripts instead:

| Command                        | What it does                                                                                                                                              |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm poll`                    | Poll every target now (skips the due check)                                                                                                               |
| `pnpm notify -- --dry-run`     | List the jobs a push would include, without sending                                                                                                       |
| `pnpm notify`                  | Send the push now (skips the due check and quiet hours)                                                                                                   |
| `pnpm seed`                    | Insert-only seed from `poller/data/companies.json` (also moves manual-only companies to a board the seed now names); slugs are confirmed via each ATS API |
| `pnpm match-report`            | Fetch the company boards and SimplifyJobs now and show which listings pass the matching rules and why the rest are rejected (writes nothing)              |
| `pnpm discover "Company Name"` | Try slug guesses against every supported ATS; prints hits, writes nothing                                                                                 |

Checks: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, and `pnpm fix`
to apply Biome / Prettier fixes. Commits follow Conventional Commits (enforced
by commitlint). CI runs the same checks plus web formatting, commit messages,
shellcheck on `deploy/backup.sh`, a `docker compose config` check and a Docker
smoke test. The web app stays on TypeScript 6 while the rest uses 7, because
typescript-eslint supports TypeScript below 6.1 only.

## Deploy

One-time setup:

1. Install Docker Desktop.
2. Create a Supabase project. In its SQL editor, give jobvr its own login:

   ```sql
   create role jobvr login password '<openssl rand -hex 24>';
   grant create on database postgres to jobvr;
   grant usage, create on schema public to jobvr;
   ```

   Tables this login creates aren't readable through Supabase's public API;
   ones the default `postgres` login creates are.
3. In the Tailscale admin console, enable MagicDNS and HTTPS certificates, then
   create an auth key (reusable is easiest).
4. Install Tailscale and the ntfy app on the phone. The machine running jobvr
   doesn't need the Tailscale app: jobvr runs its own Tailscale node in Docker.
5. Pick a long random ntfy topic (for example `openssl rand -hex 24`) and
   subscribe to it in the ntfy app.

Then:

```sh
git clone <repo> jobvr && cd jobvr
cp .env.example .env
# Edit .env:
#   SUPABASE_DATABASE_URL=postgresql://jobvr.<project>:<password>@<region>.pooler.supabase.com:5432/postgres?sslmode=verify-full
#     (Connect > Session pooler in Supabase, with the login above)
#   TS_AUTHKEY=tskey-auth-...
#   NTFY_URL=https://ntfy.sh/<your-random-topic>
#   PUBLIC_URL=https://jobvr.<your-tailnet>.ts.net
#   BACKUP_DIR=/Users/<you>/<synced folder>/jobvr-backups   (optional)
#   OPENAI_API_KEY=sk-...                       (optional: AI tiers for new companies)
pnpm app:up        # docker compose up -d --build
```

The app is now at http://localhost:3000, and at
`https://jobvr.<your-tailnet>.ts.net` from any tailnet device. On the phone,
open it in Safari or Chrome and choose "Add to Home Screen". The port is
published on 127.0.0.1 only, so nothing is reachable from the LAN.

Stop and start the `jobvr` project in Docker Desktop or OrbStack (or `docker compose stop` /
`docker compose start`). Everything goes with it, its Tailscale node included.
While it's stopped, or the machine is asleep, the page doesn't load on other devices
and no pushes go out.

With `ALLOWED_TAILNET_USERS` set, only those logins can make changes over
Tailscale. Changes from the machine's own http://localhost:3000 are allowed too
(`ALLOW_LOCAL_WRITES` in `docker-compose.yml`).

Seed the real database, or run any other script on it:

```sh
NODE_EXTRA_CA_CERTS=deploy/supabase-ca.crt DATABASE_URL='<SUPABASE_DATABASE_URL>' pnpm seed
```

Scripts only apply migrations to a local database. Against the real one they
first check its schema matches your checkout and stop if not ("deploy first").

Update: `git pull && pnpm app:up`.

### Switch machines

Start jobvr on the machine you want it on. The one that had it notices within about
half a minute and turns itself off. The new one has the same jobs, marks and settings, the
same Tailscale address, and polls on start if one is due.

- Off means off: it stays that way until you start it again, also after a shutdown or
  when Docker restarts. Crashes still restart it (`deploy/keep-running.sh`).
- On a laptop, set `STOP_AFTER_SLEEP=true` in its `.env`: closing the lid then turns jobvr
  off for good instead of pausing it. It turns off as the machine wakes, since nothing
  runs during sleep.
- A machine that's offline can't notice the other one until it's back online. Both on at
  once doesn't harm the data (polls and pushes take a lock in the database).
- After an update, `git pull && pnpm app:up` on both.
- A new machine needs the repo, the same `.env`, and a copy of the `tsstate`
  volume (the Tailscale identity); without it the node comes up as `jobvr-1`.

### Supabase's free plan

- 5 GB of transfer a month. Running takes about 10 MB an hour at a poll every
  10 minutes, so it lasts around 16 hours a day. A longer poll interval in
  Settings stretches it; the project's Usage page shows the total.
- A project unused for a week is paused. Restore it from the dashboard.
- No backups, so jobvr's own (below) are the only ones.

### Keep it reachable

- **Tailscale key expiry**: node keys expire after about 180 days, and then the
  app drops off the tailnet. In the admin console, open Machines → `jobvr` →
  "Disable key expiry", or use a tagged auth key (tagged nodes don't expire).

### Check health

- `docker compose ps`: the app shows `healthy` or `unhealthy`. Unhealthy means
  the database is unreachable, or no poll has run for 3 poll intervals (30 min).
- `curl -s https://jobvr.<your-tailnet>.ts.net/health` gives the same answer
  with `lastPollAt`.
- In the app, Settings shows the last poll, push and backup; Companies shows
  each company's status dot ("Having trouble" for a broken board, which jobvr
  tries to heal on its own).
- The poll status in the header ("polled 3 min ago") opens Logs: the server's
  recent log lines live (info and above, the last 1000 since it started,
  secrets removed), from any tailnet device.

### Roll back an update

```sh
docker compose run --rm backup --once   # before updating, if you can
git log --oneline -10                   # pick the last good commit
git checkout <commit> && docker compose up -d --build
```

If the update added a migration (a new file in `core/drizzle/`) and the older
version misbehaves on the newer schema, restore the dump taken before the
update (below). Go back to the latest with
`git checkout main && docker compose up -d --build`.

### Rotate secrets

- **ntfy topic** (if it leaked): pick a new one (`openssl rand -hex 24`),
  subscribe to it in the ntfy app, set `NTFY_URL` in `.env`, run
  `docker compose up -d`, then unsubscribe from the old topic.
- **Tailscale auth key**: only used the first time the node logs in (its state
  lives in the `tsstate` volume). Revoke it in the admin console once `jobvr`
  is up.
- **Database password**: `alter role jobvr password '<new>'` in Supabase's SQL
  editor, then update `SUPABASE_DATABASE_URL` in `.env` and `docker compose up -d`
  on every machine.

### Logs

The app logs one line per event, tagged with the part that wrote it
(`server`, `http`, `scheduler`, `poll`, `notify`, `companies`, `cleanup`,
`backup`, `poll-check`). In Docker
they're JSON; in development (`pnpm dev`) and the scripts they're plain text:

```
22:20:05.112 WARN  poll · Remedy (Greenhouse) failed (2 in a row): HTTP 404 for https://…
22:20:06.004 INFO  poll · poll finished in 4.3 s · 64 targets: 61 unchanged, 2 updated, 1 failed · +3 new, 9 refreshed, 1 closed
```

- `info`: something happened (a board had new or closed jobs, a push went
  out, a poll finished). `warn`: worth a look (a board failing, a company moved
  to needs review, the poll budget running out). `error`: a bug or an outage.
  `debug`: every board on every poll, and why a push didn't go out (not due,
  quiet hours, nothing new).
- `LOG_LEVEL` sets the level (default `info`; the `poll` and `notify` scripts
  default to `debug`). In Docker, compose sets it from `PC_LOG_LEVEL` (default
  `info`), so the `debug` from `.env.example` doesn't carry over.
- Docker keeps at most 50 MB of logs per service (5 files of 10 MB), so the
  disk never fills; older lines roll off.
- Filter them, for example the failures of the last day:
  `docker compose logs --since 24h app | jq -c 'select(.level == "warn" or .level == "error")'`,
  or one board: `... | jq -c 'select(.module == "poll" and (.msg | contains("Remedy")))'`.
- Secrets never appear: the ntfy topic URL and OpenAI key aren't logged, and
  the database is shown as `host:port/name` only. The in-app Logs page also
  scrubs anything secret-shaped (`sk-` keys, Bearer tokens, credentials in
  URLs, the ntfy topic).

### Backups

The `backup` service writes `jobvr-YYYY-MM-DD-HHMM.dump` at 03:00 Eastern and
keeps the newest 14. It waits in 5-minute naps against the wall clock (a long
sleep would stop counting while the machine sleeps), so the dump runs
up to ~5 minutes after 03:00, or soon after it wakes if it slept through
it. If jobvr was stopped at 03:00, it takes one as soon as it starts. Each result is recorded in the database: Settings shows the last
backup, and a failed backup (or none for 26 hours) sends one push a day until
it's fixed. Updating `deploy/backup.sh` with `git pull` takes effect from the
next night without recreating the container.

Each machine keeps its own backups, on its own disk unless `BACKUP_DIR` points elsewhere. Set it
to a synced folder (iCloud Drive, Dropbox) so a dead disk doesn't take them too.

Take one now (before an update, say) with:

```sh
docker compose run --rm backup --once
```

Restore with the app stopped, so nothing writes mid-restore. A dump from an
older version is fine: the app applies any newer migrations when it starts.

```sh
docker compose stop app      # on every machine
# The dumps are in BACKUP_DIR (./backups unless .env sets it)
docker compose run --rm -T --entrypoint bash backup -c \
  'pg_restore -d "$DATABASE_URL" --clean --if-exists --no-owner --single-transaction' \
  < "<BACKUP_DIR>/jobvr-2026-12-22-0300.dump"
docker compose start app
```

## Add a company

Usually nothing to do: companies that show up on the new-grad lists are added
on their own ("Add companies automatically" in Settings, on by default),
polled when they have a supported board with jobs, and otherwise kept for
their list jobs so they get a tier. With `OPENAI_API_KEY` set, the AI rater
picks each new company's tier (S to D, by how good it is for a new grad);
without it they start as C, unrated.

To add one yourself, open Companies → Add and paste a careers or job-board
link (`https://jobs.lever.co/acme`) or type the name. jobvr finds the board on
any supported ATS (or keeps the company for its list jobs if there's none) and
rates its tier. The row menu changes the tier (a tier you pick is never
overwritten), hands it back to the AI, or removes the company (removed
companies aren't added back). `pnpm discover "Company Name"` still prints
which slug guesses answer on each ATS.

The first successful poll of a new company (or after its ATS or slug changes)
is a silent baseline: its current jobs show in the app but never push.

## Add a source adapter

1. Create `poller/src/sources/<name>.ts` exporting a `SourceAdapter` (see
   `core/src/sources/types.ts`). Map each listing to a `SourceJob`, validate items
   with `validateItems`, and implement `parseUrl`, `boardSlug` and `probe` if
   it's an ATS (plus `fetchDetail` when its list has no description).
2. Register it in `poller/src/sources/index.ts`.
3. Add a fixture under `poller/src/sources/fixtures/` and tests next to the adapter.

Source ids, ATS options, the Enabled-sources setting, and canonical ID prefixes
all come from the registry, so no migration is needed.
