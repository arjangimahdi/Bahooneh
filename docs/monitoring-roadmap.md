# Monitoring roadmap

How BYadet will watch its own health and its users' behaviour, which tool answers which question, and the order to build it in. Stack: **PLG** (Prometheus + Loki + Grafana), Pino (pushing logs straight to Loki with `pino-loki`) and prom-client inside the app, and k6 playing fake users. Because BYadet has few real users yet, **k6 simulates full user sessions** against a **fake mode** of the app (fake AI, fake shop), so the dashboards fill with realistic data. The setup is built for learning locally first and is meant to move to production after the MVP (when logs switch to Grafana Alloy). Everything is open-source and self-hosted, so it works from Iran without a foreign account or payment.

Legend for the roadmap: **[Code]** = changes in the app, **[Infra]** = a server or Docker change, **[Grafana]** = dashboard or alert work.

---

## 1. Principles (apply to every step)

1. **Privacy first.** Never log or measure the user's free text, search phrases, recipient details, wizard answers or IP address. Only ids, counts, timings, statuses and fixed option ids (e.g. `occasion=birthday` is fine as a log field; free text is not). Product ids may appear in **logs**, never as metric labels.
2. **One door in the code.** The app only talks to its own `utils/monitor/` module (`logger`, `metrics`, `track`). Only that module knows Pino and prom-client. Changing a tool later means changing one folder, the same idea as `StructuredLLM` and `PartnerAdapter`.
3. **Every request has an id.** `/api/recommend` creates a `requestId` and every log line for that request carries it, so a spike on a chart leads straight to the exact requests behind it.
4. **Metrics say *that*, logs say *why*.** Metrics are counters and timers for charts and alerts. Logs are the story of one request.
5. **Low-cardinality labels.** Metric labels only take a small, fixed set of values (`stage`, `partner`, `status`, `outcome`). Anything with many values (request id, product id) goes into logs only.
6. **Monitoring never breaks the app.** If logging or metrics fail, the request continues normally.
7. **Fake and real traffic are always labelled.** k6 sends `x-traffic-source: k6`; every metric and log line carries `source` = `real` or `k6`, so every panel can show real, fake or both.
8. **k6 never touches the real Iran Router or Digikala.** It only runs against the app in fake mode (`MOCK_PROVIDERS=1`), which refuses to start in production.

---

## 2. The tools, and what each one is for

| Tool | Where it runs | Its job | Typical question it answers |
|---|---|---|---|
| **Pino** | inside the app (server) | writes structured JSON log lines to stdout | "What happened in request `r_8f2…`?" |
| **pino-loki** | inside the app (server) | pushes Pino's lines straight to Loki in small batches (MVP choice; replaced by Grafana Alloy after the MVP) | (plumbing, no questions) |
| **Loki** | monitoring server (Docker) | stores and searches log lines | "Show every Digikala 429 in the last hour" |
| **prom-client** | inside the app (server) | keeps counters and timers, exposes them at `/api/metrics` | (plumbing) |
| **Prometheus** | monitoring server (Docker) | visits `/api/metrics` every 15 s and stores the history | "How many requests per minute, how many errors?" |
| **Grafana** | monitoring server (Docker) | dashboards over Prometheus + Loki, and alerts | "Is everything OK right now? What changed?" |
| **Grafana alerting** | inside Grafana | sends a Telegram or email message when a rule breaks | "Wake me up if Digikala blocks us" |
| **k6** | your laptop | plays fake users doing **full sessions** (wizard, search, clicks, refine) against the app's **fake mode** | "What does our data look like with 10 / 50 users? Where does it get slow?" |
| **`/api/track`** | inside the app | receives click and funnel events from the browser and turns them into metrics + logs | "How many people click a product?" |
| **`/api/client-errors`** | inside the app | receives crashes from the browser and logs them | "Is the results page crashing on some phones?" |

Requirement: the app must run as a **normal, always-running Node server** (`next start`, ideally in Docker on a VPS). Prometheus needs to visit it, which does not work on serverless hosting.

---

## 3. How the pieces connect

```mermaid
flowchart LR
    U[User's browser] -- wizard, waiting room, results --> APP
    U -- clicks & funnel events --> TRACK[/api/track/]
    U -- browser crashes --> CERR[/api/client-errors/]
    K6[k6 fake users] -- full sessions, fake mode only --> APP
    subgraph APP[Next.js app]
        REC[/api/recommend/] --> PIPE[pipeline: AI 1 → shops → filters → AI 2]
        TRACK
        CERR
        LOG[monitor/logger · Pino] 
        MET[monitor/metrics · prom-client] --> METEP[/api/metrics/]
    end
    PIPE --> LOG
    PIPE --> MET
    TRACK --> LOG
    TRACK --> MET
    CERR --> LOG
    LOG -- push over HTTP, batched --> LOKI[(Loki)]
    METEP -- scrape every 15 s --> PROM[(Prometheus)]
    LOKI --> GRAF[Grafana dashboards + alerts]
    PROM --> GRAF
    GRAF -- alerts --> TG[Telegram / email]
```

---

## 4. The user flow, and what is recorded at each step

The browser sends funnel events to `/api/track` (fire-and-forget, using `navigator.sendBeacon`, so it never slows the page). The server records pipeline events itself.

```mermaid
flowchart TD
    A[Home] -->|clicks CTA| B[Wizard step 1: target]
    B --> C[Step 2: occasion]
    C --> D[Step 3: interests]
    D --> E[Step 4: anti-preferences]
    E --> F[Step 5: budget]
    F -->|submit| G[Waiting room]
    G -->|server: AI 1 → shops → filters → AI 2| H{Outcome}
    H -->|products| I[Results]
    H -->|no products| J[Empty results]
    H -->|error / timeout| K[Error screen]
    I -->|clicks 'View on Digikala'| L[Digikala, new tab]
    I -->|refine| B
    J -->|relax budget / edit limits| F
    K -->|retry| G
    K -->|refine| B
```

| # | User moment | Browser event (`/api/track`) | Server records | Metric | Shown in |
|---|---|---|---|---|---|
| 1 | Opens home | `home_viewed` | – | `funnel_events_total{event}` | Funnel panel |
| 2 | Starts the wizard | `wizard_started` | – | same | Funnel |
| 3 | Finishes a step | `wizard_step_completed` (`step`) | – | same, with `step` label | Funnel, drop-off per step |
| 4 | Submits | `wizard_submitted` | request starts: log `recommend.start` (`requestId`, option ids only) | `recommend_requests_total` (started) | Traffic panel |
| 5 | Waiting room: AI step 1 | – | log `ai.done` (step 1, ms, intents count) or `ai.failed` (kind) | `ai_requests_total{step,outcome}`, `stage_duration_seconds{stage="ai_intents"}` | AI panel |
| 6 | Waiting room: shops | – | log `partner.search` per search (partner, status, ms, cache hit); `partner.cooldown_opened` | `partner_requests_total{partner,status}`, `cache_lookups_total{result}`, `partner_cooldowns_total`, `stage_duration_seconds{stage="shops"}` | Digikala health panel |
| 7 | Waiting room: filters | – | log `filters.done` (found, kept) | `candidates{phase}` histogram | Funnel of products |
| 8 | Waiting room: AI step 2 | – | log `curation.done` (picks, ms) or `curation.fallback` (reason) | `curation_fallbacks_total{reason}`, `stage_duration_seconds{stage="ai_curation"}` | AI panel |
| 9 | Sees results | `results_viewed` (`state`: results / few / empty) | log `recommend.done` (outcome, total ms, picks, failed partners) | `recommend_requests_total{outcome}`, `request_duration_seconds` | Overview |
| 10 | Clicks a product | `product_clicked` (`partner`, `position`, `hasRationale`) | log line with product id | `product_clicks_total{partner}` | **North Star: click-through** |
| 11 | Clicks refine / relax budget / edit limits | `refine_clicked` (`from`) | – | `funnel_events_total{event}` | Funnel |
| 12 | Sees an error | `error_shown` (`code`) | log `recommend.failed` (code) | `recommend_requests_total{outcome="error_*"}` | Errors panel |
| 13 | Clicks retry | `retry_clicked` | a new request with a new id | – | Funnel |
| 13b | Closes the tab while waiting | `waiting_abandoned` (`stage`) | request cancelled, outcome `cancelled` | `funnel_events_total{event}` | Abandoned-by-stage panel |
| 14 | Browser crashes | – | log `client.error` (message, page, browser; no user data) | `client_errors_total{page}` | Errors panel |

**Click-through rate** = `product_clicks_total` ÷ results views (`funnel_events_total{event="results_viewed"}`), shown on the main dashboard.

---

## 4b. One user session, end to end

### The one pattern every browser event follows
1. **Browser:** `track("wizard_started")` sends `{event, fields, sid}` with `navigator.sendBeacon` (never waits, works while the tab closes).
2. **`/api/track`:** accepts only the allowed event names and fields (zod).
3. **Server:** adds +1 to a prom-client counter, and writes one Pino JSON line.
4. **Collectors:** Prometheus copies the counters from `/api/metrics` every 15 s; the app pushes the log lines to Loki itself (`pino-loki`).
5. **Grafana:** a panel asks Prometheus (PromQL) or Loki (LogQL).

`sid` is a random session id made by the browser when the wizard opens (kept in `sessionStorage`). It is attached to every event and sent as a header with `/api/recommend`, so one session can be followed in Loki. It contains nothing about the person. It goes into logs only, never into metric labels.

### Sara's session
| Moment | Browser sends | Server records | Grafana shows |
|---|---|---|---|
| Lands on `/wizard` | `wizard_started` | `funnel_events_total{event="wizard_started"}` +1, log `track` | `sum(increase(byadet_funnel_events_total{event="wizard_started"}[24h]))` |
| Finishes each step | `wizard_step_completed` + `step` | same counter with `step` label | funnel bars: `sum by (step) (increase(byadet_funnel_events_total{event="wizard_step_completed"}[7d]))` |
| Submits | `wizard_submitted`; `/api/recommend` with `sid` header | `requestId` created, log `recommend.start` (option ids only) | traffic per minute |
| Waits | nothing | per stage: `ai.done`, `partner.search` ×N, `filters.done`, `curation.done`, `recommend.done`; stage histograms, partner and cache counters | p95 wait: `histogram_quantile(0.95, sum by (le) (rate(byadet_request_duration_seconds_bucket[5m])))`, and per stage |
| Sees results | `results_viewed` + `state`, `count` | counter with `state` label | results vs empty |
| Clicks product 2 | `product_clicked` + `partner`, `position`, `hasRationale`, `productId` | `product_clicks_total{partner,hasRationale}` +1; log includes `productId` | click-through: `sum(increase(byadet_product_clicks_total[7d])) / sum(increase(byadet_funnel_events_total{event="results_viewed",state!="empty"}[7d]))`; top products in Loki: `topk(10, sum by (productId) (count_over_time({app="byadet"} \| json \| event="track" \| name="product_clicked" [7d])))` |
| Refines | `refine_clicked` + `from` | counter | refine rate |

### When things go wrong during a session
| Situation | What is recorded | How you notice | Where you dig |
|---|---|---|---|
| Digikala slow | `partner.search` status=timeout; shops stage ≈ 8 s | "Slow requests" alert | Loki: `{app="byadet"} \| json \| event="partner.search" \| status="timeout"`, then one `requestId` |
| Digikala blocks (429) | `partner.cooldown_opened`; `partner_cooldowns_total` +1 | "Digikala cool-down" alert | partner panel; lower `maxTickets`, longer cache |
| Iran Router out of credit | `ai.failed` kind=quota_exhausted; browser `error_shown` code=ai_unavailable | "AI credit" alert | AI panel |
| AI step 2 too slow | `curation.fallback` reason=timeout | weekly review | fallback panel; raise the 4 s limit if frequent |
| Sara closes the tab while waiting | browser `waiting_abandoned` + `stage`; server outcome=cancelled | abandoned-by-stage panel | which stage loses people |
| Results page crashes | `/api/client-errors` → `client.error`, `client_errors_total{page}` | "Browser crashes" alert | Loki by `sid`: what she did before |
| A deploy | deploy annotation on the charts | compare before/after | errors since the deploy |
| Before launch | k6 against test mode | the same dashboard under load | when wait time grows, memory |

### Browser events (the only ones `/api/track` accepts)
| Event | When | Fields |
|---|---|---|
| `home_viewed` | home opens | – |
| `wizard_started` | wizard opens | – |
| `wizard_step_completed` | a step passes "next" | `step` |
| `wizard_submitted` | submit pressed | – |
| `waiting_abandoned` | tab closed while waiting | `stage` |
| `results_viewed` | results or empty page shown | `state` (`results`, `few`, `empty`), `count` |
| `product_clicked` | "View on Digikala" clicked | `partner`, `position`, `hasRationale`, `productId` (logs only) |
| `refine_clicked` | refine / relax budget / edit limits | `from` |
| `error_shown` | error screen shown | `code` |
| `retry_clicked` | retry pressed | – |

Every event also carries `sid`.

---

## 5. Which tool for which situation

| Situation | Where you look first | Then | Alert? |
|---|---|---|---|
| "The site feels slow" | Grafana: p95 of `request_duration_seconds` and of each stage | Loki: slowest requests by `requestId` | yes, p95 > 20 s for 10 min |
| "Many users get errors" | Grafana: error rate by `outcome` | Loki: `recommend.failed` lines | yes, > 5 % for 10 min |
| "Digikala is blocking us" | Grafana: `partner_requests_total{status="429"|"403"}` and `partner_cooldowns_total` | Loki: `partner.search` lines with those statuses | yes, any cool-down opened |
| "Digikala changed its API" | Grafana: candidates found drops to ~0 while statuses stay 200 | Loki: `partner.search` with 0 products | yes, found = 0 for 15 min |
| "Iran Router is down or out of credit" | Grafana: `ai_requests_total{outcome}` by kind (`quota_exhausted`, `server_error`) | Loki: `ai.failed` lines | yes, any `quota_exhausted` |
| "Results have no reasons" | Grafana: `curation_fallbacks_total{reason}` (mostly `timeout` → raise the 4 s limit) | Loki: `curation.fallback` lines | no, review weekly |
| "Lots of empty results" | Grafana: share of `outcome="empty"`, candidates kept vs found | Loki: `filters.done` lines (which rule removes most) | no, review weekly |
| "People don't click products" | Grafana: click-through rate, clicks by `position` and `hasRationale` | – | no, the main weekly metric |
| "Users quit the wizard" | Grafana: funnel per step (`wizard_step_completed`) | – | no, weekly |
| "The results page crashes on some phones" | Grafana: `client_errors_total` | Loki: `client.error` lines | yes, a sudden rise |
| "The server is overloaded" | Grafana: CPU, memory, event-loop lag (default process metrics) | – | yes, memory > 80 % |
| "How many users can we handle?" | **k6** against test mode | Grafana during the test | – |
| "Did my last deploy break something?" | Grafana: compare before/after (add a deploy annotation) | Loki: errors since the deploy | via the error-rate alert |
| "Is the site up at all?" | Grafana: Prometheus `up` for the app target | – | yes, down for 2 min |

---

## 6. Metrics catalogue

All names start with `byadet_`. Default Node metrics (CPU, memory, event-loop lag, GC) come from `collectDefaultMetrics`.

| Metric | Type | Labels | Recorded in |
|---|---|---|---|
| `recommend_requests_total` | counter | `outcome` = `result`, `empty`, `timeout`, `ai_unavailable`, `internal`, `cancelled` | `/api/recommend` |
| `request_duration_seconds` | histogram | `outcome` | `/api/recommend` |
| `stage_duration_seconds` | histogram | `stage` = `ai_intents`, `shops`, `filters`, `ai_curation` | `recommend.ts` |
| `ai_requests_total` | counter | `step` = `intents`, `curation`; `outcome` = `ok`, `config`, `quota_exhausted`, `rate_limited`, `unreachable`, `server_error`, `bad_output`, `timeout` | `query.ts`, `curate.ts` |
| `partner_requests_total` | counter | `partner`; `status` = `200`, `4xx`, `429`, `403`, `5xx`, `timeout`, `unreachable`, `cooling` | Digikala adapter / wrappers |
| `partner_request_duration_seconds` | histogram | `partner` | Digikala adapter |
| `cache_lookups_total` | counter | `partner`; `result` = `hit`, `miss` | `withCache` |
| `partner_cooldowns_total` | counter | `partner` | `withCooldown` |
| `limit_wait_seconds` | histogram | `partner` | `withLimit` |
| `candidates` | histogram | `phase` = `found`, `kept`, `picked` | `recommend.ts` |
| `curation_fallbacks_total` | counter | `reason` = `timeout`, `ai_error`, `no_usable_picks` | `curate.ts` |
| `funnel_events_total` | counter | `event`, `step` (wizard events only) | `/api/track` |
| `product_clicks_total` | counter | `partner`, `hasRationale` | `/api/track` |
| `client_errors_total` | counter | `page` | `/api/client-errors` |

---

## 7. Log events catalogue

Every line is JSON with `time`, `level`, `event`, `requestId` (when there is one), and the fields below. Levels: `info` for normal steps, `warn` for degraded but handled (fallback, partner failed, cool-down), `error` for failures.

| `event` | Level | Fields (never user text) |
|---|---|---|
| `recommend.start` | info | occasion id, relationship id, interest ids, habit ids, budget range, intent count later |
| `ai.done` / `ai.failed` | info / error | step, ms, kind (on failure), model id |
| `partner.search` | info / warn | partner, status, ms, products returned, cache hit, retried |
| `partner.cooldown_opened` | warn | partner, strikes, cooldown seconds |
| `filters.done` | info | found, kept, dropped by rule (stock, budget, keywords, duplicates) |
| `curation.done` / `curation.fallback` | info / warn | picks, ms / reason |
| `recommend.done` | info | outcome, total ms, picks, failed partners |
| `recommend.failed` | error | code, stage reached |
| `track` | info | event name, partner, position, product id (clicks only) |
| `client.error` | error | message, page, browser family; stack trimmed |

---

## 8. Alerts (Grafana → Telegram)

| Alert | Rule | Why |
|---|---|---|
| App down | Prometheus `up == 0` for 2 min | nobody can use the site |
| High error rate | errors / requests > 5 % for 10 min | something is broken |
| Slow requests | p95 `request_duration_seconds` > 20 s for 10 min | users will leave the waiting room |
| Digikala cool-down | `increase(partner_cooldowns_total[5m]) > 0` | we are being blocked |
| Digikala returns nothing | candidates `found` average ≈ 0 for 15 min while status 200 | API shape probably changed |
| AI credit | any `ai_requests_total{outcome="quota_exhausted"}` | recommendations stop until topped up |
| Browser crashes | `client_errors_total` rises sharply | a front-end bug in production |
| Memory | process memory > 80 % of the limit for 10 min | the server may crash |

Start with these, and tune the numbers after a week of real traffic. Too many alerts get ignored.

---

## 9. Roadmap

Decisions made: **fake AI and fake shop for k6**; **k6 plays full user sessions**; **learn locally now, production after the MVP**; **logs pushed directly from the app to Loki** (Alloy after the MVP).

### Requirements before starting
| Need | Why | How |
|---|---|---|
| Docker Desktop | runs Prometheus, Loki, Grafana on the Mac | install; give it about 4 GB of memory |
| k6 | plays the fake users | `brew install k6` |
| Free ports | no clashes | app `3000`, Grafana `3001`, Prometheus `9090`, Loki `3100` |
| New env values | settings for the new parts | `LOKI_URL`, `METRICS_TOKEN`, `MOCK_PROVIDERS`, `LOG_LEVEL` (empty in `.env.example`) |
| New packages | logger and metrics | `pino`, `pino-loki`, `prom-client`; `pino-pretty` as a dev dependency |

### Phase 1 — Run the tools (Docker) **[Infra]**
- `monitoring/docker-compose.yml` with Prometheus, Loki and Grafana (pinned versions, data kept in named volumes).
- Grafana provisioned from files: Prometheus and Loki already connected as data sources.
- `monitoring/prometheus/prometheus.yml`: scrape `http://host.docker.internal:3000/api/metrics` every 15 s, with the metrics token.
- **Done when:** `docker compose up -d` gives Grafana at `localhost:3001` with both data sources working.

### Phase 2 — The logger (Pino → Loki, direct) **[Code]**
- `utils/monitor/logger.ts`: JSON lines, pushed to Loki with `pino-loki` in batches; pretty output in the terminal during dev.
- Loki labels only: `app="byadet"`, `env`, `source`. Everything else (`requestId`, `sid`, timings) inside the line.
- `redact` list as a privacy safety net (`freeText`, `footballTeam`, `term`, `search_term`, `authorization`).
- Add `pino` and `pino-loki` to `serverExternalPackages` in `next.config.ts` (Next.js must not bundle Pino's worker).
- **Done when:** one wizard run shows its lines in Grafana → Explore → Loki, sharing one `requestId`.

### Phase 3 — The metrics (prom-client) **[Code]**
- `utils/monitor/metrics.ts`: one registry kept on `globalThis` (survives hot reload), every metric from section 6 with a `source` label, plus default CPU and memory metrics.
- `app/api/metrics/route.ts`: answers only with `Authorization: Bearer <METRICS_TOKEN>`, otherwise 404.
- **Done when:** Prometheus → Targets shows the app as UP, and `byadet_` metrics appear in Grafana → Explore.

### Phase 4 — Measure the pipeline **[Code]**
- `/api/recommend` creates `requestId`, reads `sid` and `x-traffic-source`, and passes them through the pipeline.
- Each stage logs and times itself; the wrappers record cache hits, cool-downs and queue waits; both AI steps record outcomes.
- **Done when:** stage timings show in Grafana, and each request's story is readable in Loki.

### Phase 5 — User-behaviour endpoints **[Code]**
- `app/api/track/route.ts`: only the known events and fields (section 4b), each a counter + a log line.
- `app/api/client-errors/route.ts`: browser crashes into the logs.
- `utils/monitor/track.ts` (browser): `track(...)` via `sendBeacon`, with the session id `sid`; called from the wizard, waiting room and results page. `useRecommend` sends `sid` as a header.
- **Done when:** clicking through the site once by hand moves every funnel counter by one.

### Phase 6 — Fake mode **[Code]**
- `MOCK_PROVIDERS=1` (refused when `NODE_ENV=production`):
  - a **fake AI provider** in `utils/ai/providers/` (selected in `client.ts`): ideas built from the wizard answers, picks with simple reasons, random 1–4 s delay, sometimes fails or is too slow on purpose;
  - a **fake shop** `PartnerAdapter` (in `shops.ts`, behind the same wrappers): made-up products within the budget, random 0.3–2 s delay, sometimes 429 / 500 / timeout.
- The cache, cool-down and limit run for real on top of the fakes, so they show up in the charts.
- **Done when:** the whole site works without reaching Iran Router or Digikala.

### Phase 7 — k6 fake users **[Code]**
- `loadtest/personas.json`: 20–30 realistic wizard answers.
- `loadtest/session.js`: each virtual user plays a full session with thinking pauses: `home_viewed` → `wizard_started` → `wizard_step_completed` ×5 (some quit halfway) → `wizard_submitted` → `POST /api/recommend` → `results_viewed` → `product_clicked` (more likely for top positions) → sometimes `refine_clicked` and a second search, sometimes `waiting_abandoned`. Every request has `x-traffic-source: k6` and its own `sid`.
- Scenarios: `normal` (steady 10 users), `spike` (0 → 50 in a minute), `bad-day` (fake shop blocking often, fake AI slow).
- **Done when:** after 15 minutes of `normal`, every dashboard panel shows realistic lines.

### Phase 8 — Grafana dashboard and alerts **[Grafana]**
- One dashboard saved as JSON in `monitoring/grafana/dashboards/`: request rate, error rate, p95 total and per stage, Digikala health, AI fallbacks, wizard funnel, click-through rate, CPU and memory, live error logs; a `source` dropdown (real / k6 / both).
- Optional while learning: one alert (error rate > 5 %) to Telegram.
- **Done when:** the `spike` and `bad-day` scenarios are clearly visible.

### After the MVP (production)
- Logs: the app writes to stdout and **Grafana Alloy** ships them to Loki (drop `pino-loki`).
- Run the stack on the server, Grafana behind a login, retention rules (e.g. logs 14 days, metrics 30 days).
- Optional: k6 browser mode for real page loads and browser errors; tracing with Tempo if needed.

## 10. Decisions
| Decision | Choice |
|---|---|
| AI and shop during k6 runs | fake (`MOCK_PROVIDERS=1`) |
| What k6 simulates | full user sessions |
| Goal | learn locally now; production after the MVP |
| Logs path | direct push with `pino-loki`; Alloy after the MVP |
| Still open | where the stack runs in production; alert channel (Telegram suggested); retention |
