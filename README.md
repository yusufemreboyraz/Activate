# Activate

**Who's here?** Activate is a live presence board for Slack teams. It reads every member's Slack presence every two minutes and turns it into a dashboard people actually want to open: who is active right now, today's comings and goings, a 24-hour timeline per person, the week in bars and the whole year as a heatmap. It runs for several workspaces at once, signs people in with their Slack account, and on a phone `/activate` in Slack hands you a one-tap sign-in link.

It is built to be looked at: a concert poster in stock paper, ink, hard shadows and tilted stickers, where the numbers are set big enough to read from across the room. Every screen speaks **English and Turkish**, switched with one tap, with dates, durations and capitals done properly in both (`5h 55m` / `5sa 55dk`, and `İ` stays `İ`).

![Today: 5 of 7 active, today's log, and the team as poster cards](docs/screenshots/today-afis.png)

<table>
  <tr>
    <td width="68%"><img src="docs/screenshots/person-afis.png" alt="A person's day: totals, 24-hour timeline, sessions, the week, and the year as a heatmap"></td>
    <td width="32%"><img src="docs/screenshots/today-afis-mobile.png" alt="Today on a phone"></td>
  </tr>
</table>

![Sign-in: Who's here?](docs/screenshots/signin-afis.png)

<sub>Screenshots use the local demo seed (`pnpm db:seed`): made-up workspaces and people, believable activity.</sub>

## What you get

- **Today, live.** A big "5/7 ACTIVE" headline, the team's total for the day, and a log of the latest arrivals and departures. Active people sort first; each card shows today's total, how long they've been on, and a 24-hour strip with a "now" marker.
- **Any day in the past.** Step back day by day or pick a date; the whole board, every card and every person page follows.
- **A page per person.** Total, number of sessions, longest stretch, first and last activity, a full-day timeline, the list of sessions, the week as bars and the year as a clickable heatmap.
- **Office hours that mark themselves.** Everyone enters their weekly office hours once (different per day, several per day). Activate then marks each one done, partly done or missed from Slack activity, shows time spent outside the plan, and lets people add an excuse for one or several hours ahead of time or after. The office hours page shows the whole team's week; the plan also appears as dashed boxes on every day strip.
- **Team tables instead of Notion.** Each workspace keeps as many tables as it needs (a task list, a content calendar, anything else), names them and chooses its own columns: text, number, select, multi-select, person (the workspace's Slack members), date, checkbox and link. Each table can be looked at as a table, a board grouped by a select column, or a month calendar by a date column, with shared filters, sorting and hidden columns per view. A row opens at the side with every column, its subtasks and a description in simple markdown (headings, lists, to-dos, links). Subtasks are real rows with the same columns, one level deep: they fold under their parent in the table (▸), show as "2/4" progress, and can be ticked off in the panel, where a select option marked "counts as done" decides what finished means. Templates start a task list or a content calendar in one click. Everyone in the workspace can see and edit; only the creator or an admin deletes a table, and a deleted row can be brought back from the "Undo" toast.
- **A sidebar for getting around.** The workspace switcher, Today (with the live count), Office hours and your own page, every table of the workspace, and the team with a live dot per person. ⌘K searches pages, people, tables and row titles; ⌘\ hides the sidebar (remembered). On a phone the sidebar is a drawer behind ☰. Every page shares one header: what it belongs to, the title, and its controls (day or week steps, + New) on the right.
- **New features explain themselves.** A short, skippable tour points at the real controls (office hours tab, your week, the plan editor, excuses, the team grid, Slack, tables); it is offered once per person and can be replayed from the user menu. People who already took an earlier tour are only shown what is new since. When Activate needs a new Slack permission, the workspace's own Slack admins get a one-click "Reconnect the workspace" banner, and everyone else sees who can do it plus a ready-made message to send them.
- **English and Turkish.** One tap in the header switches the whole interface, including weekdays, months and durations.
- **Several workspaces.** Each connected Slack workspace gets its own tab with a head count. People see only the workspaces they are a current, non-guest member of.
- **Sign in with Slack, or with one tap.** Desktop users sign in with Slack. On a phone, typing `/activate` in any Slack chat replies (only to you) with your time today and this week and a sign-in button: a one-time link valid for 10 minutes.
- **Honest numbers.** Activate measures Slack presence, not work: someone is "active" while a Slack client is open and in use. The interface says so on every page, and nothing ranks people against each other. Tell your team their presence is recorded before you turn it on.

## How it works

- **Polling.** Cloud Scheduler calls `POST /api/cron/check-presence` every 2 minutes with the `X-Cron-Secret` header. For every connected workspace the route lists members (`users.list`) and reads each member's presence (`users.getPresence`, five at a time; `@slack/web-api` honours Slack rate limits).
- **Sessions.** `lib/presenceSession.ts` is a pure state machine: a member who turns active opens an `ActivitySession`, staying active extends it (`lastSeen`), going away closes it. If no reading arrived for more than 10 minutes (a missed scheduler run, a Slack outage), the open session is closed at the last time the member was actually seen, not stretched across the gap. Members who leave the workspace get their session closed.
- **Office hours.** A weekly plan per person (`office_hour_blocks`) is versioned rather than edited in place: saving closes the rows in force yesterday and opens new ones today, so past days are always judged against the plan that applied then. Status is never stored; `lib/officeHours.ts` works it out from the merged sessions on each render: at least 90% of a block active is done, under 5 minutes is missed, anything between is partly done. Excuses (`office_hour_excuses`) keep the block's time range for that date, so they stay put if the plan changes.
- **Tables.** `task_tables` hold `task_properties` (columns), `task_rows` and `task_views`. A row's cells live in one JSONB object keyed by column id, and each cell is saved on its own key (`values || jsonb_build_object(...)`), so two people editing different cells of a row never overwrite each other. Changing a column's type converts every cell (text becomes options, options become text); removing an option clears it from the rows that had it. Filtering, sorting, board grouping and the calendar grid are pure functions in `lib/tables.ts`, shared by the server (validation) and the browser (the page edits a local copy at once, then saves; a failed save says why and reloads). Writes go through `lib/tablesData.ts`, which checks the viewer can see the table's workspace first. Rows and tables are deleted softly (`deleted_at`). A subtask points at its parent (`parent_id`, one level, checked in `lib/tablesData.ts`); deleting a parent bins its subtasks with the same timestamp, so undo restores exactly those.
- **One run at a time.** A lease row in `cron_locks` (`withCronLease` in `lib/presenceSync.ts`) stops two overlapping runs from both writing sessions.
- **Days are local.** Day boundaries and times use `APP_TIMEZONE` (default `Europe/Istanbul`), see `lib/time.ts`.
- **Rendering.** Pages are React Server Components that read the day straight from Postgres (`lib/dashboard.ts`, `lib/activityService.ts`) and refresh themselves while the day is live. Authenticated JSON routes (`/api/workspaces`, `/api/user-statuses`, `/api/activity`, `/api/activity/heatmap`) expose the same data.
- **Slash command.** `POST /api/slack/webhook` verifies Slack's request signature and answers `/activate` with the caller's active time today and this week, today's office hours and a sign-in link, visible only to them. `/activate mazeret [text]` opens a modal listing the caller's office hours from yesterday to a week ahead, grouped by day, to excuse one or several at once; `/activate kanal` (admins) picks the channel excuses are announced in. Announcements are edited when an excuse is deleted.
- **Reminders.** After each presence sync the cron DMs everyone whose office hour starts within 10 minutes, unless they are already active, already excused it or turned reminders off; a row in `office_hour_reminders` makes each one go out once (`lib/slackOfficeHours.ts`).
- **Design and language.** The look is design tokens over one set of components (`app/styles/tokens.css`, `app/styles/app.css`, `components/brand/`), with the rules in `DESIGN.md`. Every string, plus date and duration formatting, lives in `lib/i18n.ts` in Turkish and English; the TR/EN switch stores the choice in a cookie, so the server renders the right language first.

## Security model

- **Who sees what.** Anyone can sign in with Slack, but a signed-in person sees a workspace only while their verified Slack email belongs to a current, non-guest member of it (`lib/access.ts`). Membership comes from the presence sync, so someone who leaves a workspace loses access within one polling interval. Pages and API routes for a workspace answer 404 to everyone else.
- **Reconnecting** a workspace (to grant a bot scope added later) is also open to that workspace's Slack admins and owners (`users.list` `is_admin`/`is_owner`, `lib/reconnect.ts`): `/api/slack/install?team=<id>` pins the team in a short-lived cookie, and the callback refreshes only that already-connected workspace.
- **Admins** (`ADMIN_EMAILS`) follow the same viewing rule; being an admin only adds the right to connect a workspace ("＋ Slack workspace bağla" in the user menu, `/api/slack/install`), which also requires a one-time `state` cookie that the OAuth callback checks. `SLACK_ALLOWED_TEAM_IDS`, when set, limits which Slack workspaces can be connected at all.
- **Sign-in links** from `/activate` are 256-bit random tokens stored only as SHA-256 hashes, valid for 10 minutes and usable once (`lib/loginLink.ts`). Slack's request signature is what vouches for the user.
- **Every non-public route** is gated twice: by the middleware (`auth.config.ts`, `authorized`) and inside each route handler. Public paths are listed explicitly; each one authenticates its caller itself (Slack signature, cron secret, OAuth state).
- **Bot tokens** are stored AES-256-GCM encrypted (`lib/tokenCrypto.ts`, key in `TOKEN_ENCRYPTION_KEY`).
- **Database TLS** is fully verified against the Supabase root CA pinned in `prisma/supabase-root-ca-2021.crt` (`DATABASE_SSL_CA_FILE`). Row Level Security is enabled on every table with no policies, and the Supabase Data API is turned off, so nothing is reachable through Supabase's REST endpoints.

## Stack

Next.js 15 (App Router, React 19), TypeScript, Auth.js v5 (Slack OIDC + one-time links), Prisma 6 on Postgres (Supabase), `@slack/web-api`, Vitest. Runs on Cloud Run with Cloud Scheduler; total running cost is within free tiers.

## Infrastructure

| Piece | Where | Cost |
|---|---|---|
| App | Cloud Run service `activate`, project `<gcp-project>`, region `europe-west1` | Free tier |
| Schedule | Cloud Scheduler job `check-presence`, every 2 minutes | Free (3 jobs per billing account) |
| Secrets | Secret Manager in `<gcp-project>` | Cents |
| Database | Supabase project `activate` (eu-west-1), Free plan, session pooler | $0 |

Supabase pauses Free projects after a week without database activity. The two-minute poll keeps it active.

## Environment variables

```env
# Postgres (Supabase session pooler, port 5432). No sslmode in the URL; TLS comes from the CA file.
DATABASE_URL=postgresql://postgres.<ref>:<password>@aws-1-eu-west-1.pooler.supabase.com:5432/postgres
DATABASE_SSL_CA_FILE=/app/certs/supabase-root-ca-2021.crt   # unset for a local database

APP_BASE_URL=https://activate-75469006922.europe-west1.run.app
APP_TIMEZONE=Europe/Istanbul

# Dashboard access
AUTH_SECRET=                 # openssl rand -hex 32
AUTH_TRUST_HOST=true
ADMIN_EMAILS=a@example.com,b@example.com   # may connect workspaces
SLACK_ALLOWED_TEAM_IDS=                    # optional: only these Slack team IDs can be connected

# Slack app
SLACK_CLIENT_ID=
SLACK_CLIENT_SECRET=
SLACK_SIGNING_SECRET=

# Cron + token encryption
CRON_SECRET=                 # openssl rand -hex 32
TOKEN_ENCRYPTION_KEY=        # openssl rand -base64 32
```

## Slack app

`app.slack.manifest.json` is the app's manifest (paste it into the app's **App Manifest** page). Bot scopes are `users:read`, `users:read.email`, `commands` and `chat:write` (excuse announcements and reminder DMs); interactivity posts to `/api/slack/webhook` (the excuse modal and its buttons), and the App Home messages tab is on so reminders can arrive as DMs. Adding a scope means every connected workspace has to be connected once more ("Slack workspace bağla"); user scopes `openid`, `email`, `profile` are for Sign in with Slack. Redirect URLs cover both the bot install callback (`/api/auth/slack/callback`) and the sign-in callback (`/api/auth/callback/slack`).

## Development

```bash
pnpm install
pnpm db:test:up              # local Postgres on :54329 for tests (Docker)
pnpm test                    # vitest; refuses to run against a non-local database
pnpm lint && pnpm typecheck

# Look at every screen without Slack: demo data + a local session cookie
DATABASE_URL=postgresql://postgres:postgres@localhost:54329/activate_dev SEED_VIEWER_EMAIL=dev@activate.test pnpm db:seed
pnpm dev
```

Tests never touch a hosted database: `vitest.config.ts` points `DATABASE_URL` at the local container and aborts if the host is not local.

## Deploying

```bash
# Database migrations (Linux image, strict TLS against the pinned CA)
docker build --target migrate -t activate-migrate .
docker run --rm -e DATABASE_URL="<url>?sslmode=require&sslcert=/app/prisma/supabase-root-ca-2021.crt&sslaccept=strict" activate-migrate

# App
gcloud run deploy activate --source . --project <gcp-project> --region europe-west1
```

`gcloud run deploy --source` keeps the existing environment variables and secrets of the service.

## License

MIT. See `LICENSE`.
