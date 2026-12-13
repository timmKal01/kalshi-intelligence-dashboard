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
  press the button, labelled `live levels`.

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

```
GET    /api/status                      booleans and names, no secrets
GET    /api/overview
GET    /api/markets                     filter, sort, paginate, unique facets
GET    /api/markets/[ticker]            one market with candles, trades, fees, sources
GET    /api/analytics
GET    /api/events
GET    /api/events/[eventTicker]
GET    /api/trades
GET    /api/orderbook?ticker=...        stored aggregate; &levels=1 reads Kalshi live
GET    /api/watchlists                  lists with resolved members and stats
POST   /api/watchlists
PATCH  /api/watchlists/[id]             add or remove a ticker
DELETE /api/watchlists/[id]
GET    /api/monitors                    rules, alerts, summary
POST   /api/monitors
PATCH  /api/monitors/[id]
DELETE /api/monitors/[id]
POST   /api/monitors/check              evaluate rules over the cached snapshot
GET    /api/monitors/check              same evaluation, for Vercel Cron
GET    /api/runs                        Actor runs and configuration state
POST   /api/runs                        start a run (rate limited, optional secret)
GET    /api/runs/[runId]                run detail and a dataset preview
POST   /api/runs/[runId]                import that run
GET    /api/runs/[runId]/csv            stream the run dataset as CSV
GET    /api/snapshot                    current snapshot meta
POST   /api/snapshot                    re-import the newest successful run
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
screen something to read.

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
   (which sends it as `Authorization: Bearer <secret>`) can use that scheduled path. The
   Monitoring page uses `POST` to the same route and is rate limited per IP.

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
- 67 unit tests across normalization, metrics, filtering and CSV, validation, the store, demo
  determinism, event summarising and monitor evaluation.
- Production build passes; every read endpoint and the write flows were smoke tested against
  `next start`, in demo mode.

## Pending, by design

- **Background scheduler.** No queue or worker process. `vercel.json` schedules
  `GET /api/monitors/check` daily; the app will not poll on its own.
- **Accounts and multi tenancy.** The store is single tenant. Add auth and a tenant prefix before
  opening it to a team.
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
src/app/                 ten pages and every route handler
src/app/api/             server only endpoints; the token lives here
src/lib/apify/           thin Apify REST client, timeout, redaction
src/lib/data/            snapshot service, watchlists, monitors, overview, events
src/lib/kalshi/          normalize, metrics, query/CSV, order book
src/lib/store/           file, Upstash and memory adapters behind one interface
src/lib/demo/            deterministic sample rows for demo mode
src/lib/validation/      Zod schemas, including a mirror of the Actor input schema
src/lib/api/             response helpers, rate limits, run permission
src/components/          shell, UI primitives, charts, shared bits
test/                    unit tests, no network
```

## Related

- Actor: [kalshi-market-intelligence](https://apify.com/m_ctim/kalshi-market-intelligence)
- Arbitrage companion: [kalshi-polymarket-arbitrage](https://apify.com/m_ctim/kalshi-polymarket-arbitrage)

Public Kalshi data only. No accounts, no cookies, no scraping behind a login. A missing value is
shown as a dash, never as zero.
