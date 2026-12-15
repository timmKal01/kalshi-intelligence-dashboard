# Kalshi Market Intelligence

A prediction market terminal built on the public output of the
[`kalshi-market-intelligence`](https://apify.com/m_ctim/kalshi-market-intelligence) Apify Actor.

Ten screens over one imported snapshot: browse markets, chart probabilities, group them into
events, read public trades, inspect the order book, set threshold alerts, keep watchlists, start
and import Actor runs, and check exactly which run every number came from.

The dashboard does not scrape Kalshi itself. It reads the rows an Actor run already produced, so
the data contract is the Actor's dataset and nothing is invented on the way in.

---

## What is real, and what is not

This matters more in a trading interface than anywhere else, so the rules are enforced in the
code, not just promised in a README.

| Claim | How the app handles it |
| --- | --- |
| Is this live? | Every response carries a `provenance` block. With no Apify credentials, the app serves generated sample rows and marks every screen `demo`, including a reason. Demo rows never mix with live rows. |
| Is a blank a zero? | No. A missing quote, spread, volume or open interest is rendered as a dash, and filters that depend on a value exclude the row rather than treating the blank as zero. |
| Is the book empty or just not collected? | Separate states. The Actor stores aggregate depth, not a level ladder; the page says "not collected" rather than "no liquidity". Level ladders come from a clearly labelled live read. |
| Who traded? | Nobody is named. Only Kalshi's public trade prints are shown. Public trades do not identify a trader, and the app never implies otherwise. |
| Is this history complete? | Candles are only what the run returned. A gap is a gap: the chart says there is not enough history rather than drawing a line through it. |
| Are event titles Kalshi's? | No. The Actor's market rows carry no event title, so the Events page groups markets by their event ticker and states that the group label is derived. |

Two order book sources are shown side by side and are never merged:

- `actor_aggregate`: the depth the Actor measured during its run (contracts and notional per side).
- `kalshi_public_orderbook`: a live read of the level ladder for one ticker, fetched only when you
  press the button, labelled `live levels` (Pro plan).

---

## Accounts, plans and billing

The landing page at `/` is public and shows aggregate counts plus at most three markets from the
latest snapshot, labelled live or demo exactly like the terminal. Everything else sits behind an
account: `/overview`, the explorer, analytics, events, trades, order book, monitoring, watchlists,
runs and settings. Anonymous requests are redirected to `/sign-in`; API routes return `401`.

- **Sign up** with email and password. Passwords are hashed with Node's `scrypt` and a per-user
  salt. Sessions are random 32-byte tokens in an `HttpOnly`, `SameSite=Lax` cookie (`kid_session`),
  and the store keeps only the SHA-256 hash of the token. Sessions slide forward for 30 days.
- The **first account created** becomes the owner (`role: owner`). Additional owner emails can be
  listed in `ADMIN_EMAILS`. Owners get the **Accounts** page (`/admin`).
- **Multi tenancy:** watchlists, monitors and alerts are stored under keys that include the account
  id (`watchlists:<userId>`, `monitors:<userId>`, `alerts:<userId>`), so one account cannot read or
  change another's rows. The snapshot cache is shared.
- **Polar** is the merchant of record. Checkout is created server side (`POST /api/billing/checkout`)
  and redirects to Polar's hosted page; the customer portal (`POST /api/billing/portal`) lets a
  subscriber update or cancel. `/api/billing/webhook` verifies Polar's Standard Webhooks signature
  (`webhook-id`, `webhook-timestamp`, `webhook-signature` HMAC) before changing a plan. Without the
  `POLAR_*` variables the app still works: accounts stay on Free, Settings says billing is not
  configured, and checkout answers `412` with a clear message. No fake checkout is shown.

| Limit | Free | Pro |
| --- | --- | --- |
| Markets per explorer query (and CSV) | 100 | 5,000 |
| Watchlists | 3 | 50 |
| Monitor rules | 2 | 40 |
| CSV export (explorer, trades, run dataset) | no | yes |
| Live order book levels (`levels=1`) | no | yes |
| Start Actor runs from the dashboard | no | yes |

Limits are enforced on the server in every route handler (`src/lib/auth/entitlement.ts`). Importing
an existing run, reading every screen, saving up to the plan's rows and evaluating alerts stay
available on Free. Manual Pro grants from `/admin` never expire; a Polar subscription applies until
its `current_period_end`, after which the account falls back to Free automatically.

---

## Screens

| Section | What it does |
| --- | --- |
| **Overview** | Headline counts, average implied probability, 24h volume and open interest, volume and probability series, top markets, movers, unusual activity, approaching resolution, the current run. |
| **Market Explorer** | Server side filter, sort, paginate and CSV export over the imported snapshot. Filters cover text, category, status, probability, spread, volume, open interest and priced/unpriced. |
| **Market Analytics** | Probability distribution, category breakdown, spread quality, priced coverage, extremes, liquidity coverage, movers, series. |
| **Events** | Markets grouped by event ticker with summed volume, open interest and median probability. Groups are derived, and the page says so. |
| **Trading Activity** | Public trade prints, block trade filter, size and side, per market and overall, with an honest note that prints are anonymous. |
| **Order Book** | Stored aggregate depth plus an on demand, separately labelled live level ladder and depth chart. |
| **Market Monitoring** | Threshold rules over the imported snapshot: probability move, volume change, spread change, large trade, approaching expiry. A rule stores a baseline on its first check and only fires on a change after that. Optional webhook delivery. |
| **Watchlists** | Durable server side lists. A ticker the current run did not return is kept and flagged, never silently dropped. |
| **Runs & Datasets** | Start a run with the Actor's real input fields, import a run by id or the newest successful one, preview dataset rows, download a dataset as CSV, and see the imported snapshot's provenance. |
| **Settings** | Booleans and names only, never secrets. Environment variables, storage kind, runtime facts, deploy and local commands, and the implemented versus pending feature list. |

---

## Data contract

The dashboard normalizes the Actor's rows into four row types, all carrying `rowType`:

- `market` and `snapshot`: quotes, probability, spread, volume, open interest, liquidity, rules.
- `trade`: public prints.
- `candle`: OHLC and bid/ask candles.
- `note` and `error`: free rows the Actor writes when there is nothing to return or an input is bad.

`src/types/index.ts` is the single type file for the whole app. `src/lib/kalshi/normalize.ts`
turns raw rows into that contract, deduping markets by ticker with the freshest `collectedAt`.
`src/lib/kalshi/metrics.ts` derives probability, movers, unusual activity and aggregates, and
always returns `null`, never `0`, for an unknown.

### API routes

All routes are server side and return `{ ok, data }` or `{ ok: false, error: { message } }`.
Every route except the landing teaser, the auth routes and the Polar webhook requires a signed in
session; the plan gates are noted below.

```
GET    /api/public/teaser               public: counts, at most 3 markets, plan limits
POST   /api/auth/sign-up                create account, first one becomes owner
POST   /api/auth/sign-in                email + password, sets session cookie
POST   /api/auth/sign-out               clears session cookie and record
GET    /api/auth/me                     current account and plan, or 401
GET    /api/status                      account, plan and integration booleans, no secrets
GET    /api/overview
GET    /api/markets                     filter, sort, paginate, unique facets; capped by plan
GET    /api/markets/[ticker]            one market with candles, trades, fees, sources
GET    /api/analytics
GET    /api/events
GET    /api/events/[eventTicker]
GET    /api/trades                      CSV needs Pro
GET    /api/orderbook?ticker=...        stored aggregate; &levels=1 needs Pro
GET    /api/watchlists                  lists with resolved members and stats
POST   /api/watchlists
PATCH  /api/watchlists/[id]             add or remove a ticker
DELETE /api/watchlists/[id]
GET    /api/monitors                    rules, alerts, summary
POST   /api/monitors
PATCH  /api/monitors/[id]
DELETE /api/monitors/[id]
POST   /api/monitors/check              evaluate only the caller's rules (signed in, rate limited)
GET    /api/monitors/check              cron path: every account, needs CRON_SECRET Bearer
GET    /api/runs                        Actor runs and configuration state
POST   /api/runs                        start a run (Pro, rate limited, optional secret)
GET    /api/runs/[runId]                run detail and a dataset preview
POST   /api/runs/[runId]                import that run
GET    /api/runs/[runId]/csv            stream the run dataset as CSV (Pro)
GET    /api/snapshot                    current snapshot meta
POST   /api/snapshot                    re-import the newest successful run
POST   /api/billing/checkout            creates a Polar checkout session (412 if not configured)
POST   /api/billing/portal              opens the Polar customer portal
POST   /api/billing/webhook             public, HMAC verified, updates plan on subscription events
GET    /api/admin/users                 owner only: list accounts (no hashes, no sessions)
PATCH  /api/admin/users                 owner only: grant/remove Pro or disable an account
```

Query strings and request bodies are validated with Zod. Failures return `422` with a readable
message; an Apify precondition returns `412`; a missing run returns `404`.

---

## Getting started

```bash
cp .env.example .env.local     # add APIFY_TOKEN and APIFY_ACTOR_ID
npm install
npm run dev                    # http://localhost:3000
```

Then open **Runs & Datasets** and press **Import latest**. The first import gives every other
screen something to read. If you are on a fresh store, visit `/sign-up` first: the account you
create there becomes the owner.

Without credentials the app still boots: it serves clearly labelled demo rows so the interface
can be reviewed, and every screen shows the `demo` badge and the reason.

### Scripts

```bash
npm run dev      # development server
npm run build    # production build
npm run start    # serve the production build
npm run lint     # tsc --noEmit
npm test         # vitest run
```

`npm run lint`, `npm test` and `npm run build` all pass on this tree.

---

## Deploy on Vercel

1. Import the repository into Vercel.
2. Set `APIFY_TOKEN` and `APIFY_ACTOR_ID` in the project environment.
3. Add durable storage. Either install **Upstash for Redis** from the Vercel Marketplace
   (it injects `KV_REST_API_URL` and `KV_REST_API_TOKEN`), or create a database at
   upstash.com and set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`. Both pairs
   point at the same REST API and either one is read. Vercel's filesystem is read only;
   without a store the app falls back to memory and says so in Settings.
4. Deploy, open **Runs & Datasets**, press **Import latest**.
5. Monitoring alerts are evaluated only when something calls the check route. `vercel.json`
   schedules `GET /api/monitors/check` once a day; set `CRON_SECRET` so only Vercel's cron
   (which sends it as `Authorization: Bearer <secret>`) can use that scheduled path. That path
   evaluates every account's rules. The Monitoring page uses `POST` to the same route, signed in
   and rate limited, and only evaluates the caller's own rules.
6. Create an account at `/sign-up`: the first account becomes the owner and can open `/admin`.
   List more owners in `ADMIN_EMAILS` if needed.
7. Optional billing: create a Polar organization and a product for the Pro plan, then set
   `POLAR_ACCESS_TOKEN`, `POLAR_PRODUCT_ID`, `POLAR_WEBHOOK_SECRET` and `POLAR_SERVER`
   (`production` or `sandbox`). Point a Polar webhook at `https://<your-domain>/api/billing/webhook`
   for subscription events. Until these are set, the app runs as Free-only and checkout returns
   `412` with a clear message.

There is no background worker in this app. Alerts exist only when something calls the check route.

### Cost

Data collection is billed by the Actor, not by this dashboard:

- `market-row` $0.001, `trade-row` / `candle-row` / `snapshot-row` $0.0002 per row.
- `note` and `error` rows are free.

Starting a run from the Runs page spends real credits. The page never starts runs on load, the
route is rate limited, and it can require `RUN_API_SECRET` via the `x-run-secret` header. A
discovery run of 50 markets is roughly five cents; trades and candles add rows and cost.

---

## Implemented

- Import by run id or newest successful run, with normalization, dedupe, cache caps and provenance.
- All ten sections reading the same imported snapshot.
- Email and password accounts with scrypt hashes, hashed session tokens, a public landing page with
  a small live-or-demo teaser, and a private terminal behind sign-in.
- Per-account watchlists, monitors and alerts; owner Accounts page for manual Pro grants and
  account disabling.
- Free and Pro plans enforced server side; Polar checkout, customer portal and HMAC-verified
  subscription webhook driven by environment variables.
- Server side filtering, sorting, pagination and CSV export, with missing values excluded rather
  than zeroed.
- Durable watchlists and monitor rules: file store locally, Upstash on Vercel, explicit in-memory
  fallback with a visible warning.
- Monitor evaluation with per rule baselines, direction filters, demo flagging and an optional
  webhook that never fails the check.
- Live Kalshi order book levels for a single ticker, read on demand and labelled as a separate
  source from the Actor aggregate.
- Explicit demo mode when credentials are missing, with every row and every screen labelled.
- Zod validation on every query and body, rate limits on writes, optional run secret, token
  redaction in error messages, and a status endpoint that exposes no secrets.
- 101 unit tests across normalization, metrics, filtering and CSV, validation, the store, demo
  determinism, event summarising, monitor evaluation, password hashing, sessions, plan limits,
  per-account isolation and Polar webhook signatures.
- Production build passes; sign up, sign in, plan gates, admin grants, multi-account isolation and
  anonymous gating were smoke tested against `next start`.

## Pending, by design

- **Background scheduler.** No queue or worker process. `vercel.json` schedules
  `GET /api/monitors/check` daily; the app will not poll on its own.
- **Live Polar checkout.** The code is complete and tested against signed fixtures, but checkout is
  only active once a Polar organization, Pro product and webhook secret are configured in the
  environment.
- **Kalshi event titles.** The Actor dataset has no event title field, so groups are derived from
  the event ticker.
- **Level ladders from the Actor.** The Actor stores aggregate depth only. The ladder is read from
  Kalshi on demand, per market.
- **Trader identity.** Never. Public trades do not identify who traded, and the app will not imply
  that they do.
- **Historical backfill beyond the Actor.** History is what the run returned; the Actor's
  key-value history store can fill missing candles for a market the run skipped, but the dashboard
  does not fabricate a continuous series.

---

## Layout

```
src/app/                 public landing, sign-in/sign-up, and the (app) group behind auth
src/app/(app)/           ten terminal pages plus /admin and the signed-in shell layout
src/app/api/             server only endpoints; secrets live here
src/lib/auth/            password hashing, accounts, sessions, guards, plan entitlement
src/lib/billing/         Polar client, checkout/portal, webhook signature verification
src/lib/apify/           thin Apify REST client, timeout, redaction
src/lib/data/            snapshot service, watchlists, monitors, overview, events (per account)
src/lib/kalshi/          normalize, metrics, query/CSV, order book
src/lib/store/           file, Upstash and memory adapters behind one interface
src/lib/demo/            deterministic sample rows for demo mode
src/lib/validation/      Zod schemas, including a mirror of the Actor input schema
src/lib/api/             response helpers, rate limits, run permission
src/middleware.ts        edge gate: public pages vs everything needing a session cookie
src/components/          shell, UI primitives, charts, shared bits
test/                    unit tests, no network
```

## Related

- Actor: [kalshi-market-intelligence](https://apify.com/m_ctim/kalshi-market-intelligence)
- Arbitrage companion: [kalshi-polymarket-arbitrage](https://apify.com/m_ctim/kalshi-polymarket-arbitrage)

Public Kalshi data only. No Kalshi account, no Kalshi cookies, no scraping behind a Kalshi login
(the app's own user accounts and sessions are described above). A missing value is shown as a
dash, never as zero.
