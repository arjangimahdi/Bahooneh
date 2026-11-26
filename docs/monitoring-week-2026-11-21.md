# BYadet monitoring plan · November 21–27, 2026

**Time available:** 31 hours. Saturday–Wednesday are 3 hours each. Thursday and Friday are 8 hours each.

**Starting point:** Phase 4, request accounting. The stack configuration, metrics endpoint, and AI intent timer are in place. See the [main monitoring roadmap](./monitoring-roadmap.md) for the full project scope.

**Friday’s target:** In Grafana, see the volume and outcomes of recommendations, identify the slowest stage, and follow one request by its ID in Loki. Be able to explain where each signal came from.

## Saturday, Nov 21 · Follow the data · 3 hours

- [ ] **60 min — Start the local stack.** Start the app, Prometheus, Loki, and Grafana. Find the app in Prometheus Targets and check that it shows `UP`.
- [ ] **75 min — Trace one metric.** Find a metric in `/api/metrics` and query it in Grafana Explore. Find a BYadet log in Loki Explore if traffic is available.
- [ ] **45 min — Sketch the data paths.** Explain what Prometheus pulls, what the app sends to Loki, and how Grafana reads both. Note any setup blockers.

## Sunday, Nov 22 · Give each request one outcome · 3 hours

- [ ] **45 min — Read `/api/recommend`.** Follow a normal result, empty result, client disconnect, server deadline, and unexpected error. Find where the route learns each outcome.
- [ ] **90 min — Finish request accounting.** Record one outcome and one duration per accepted request. Separate `cancelled` from `timeout` and log known error codes in place of raw errors.
- [ ] **45 min — Find both signals.** Locate a request’s outcome in Prometheus and its completion log in Loki. If you need fake providers first, return to this on Thursday.

## Monday, Nov 23 · Find where time goes · 3 hours

- [ ] **35 min — Map the pipeline.** List AI intent generation, shops, filtering, and AI curation in order.
- [ ] **100 min — Finish the stage timers.** Add timing for shops, filtering, and curation. Record how many candidates were found, kept, and picked.
- [ ] **45 min — Compare total and stage duration.** Use Explore when you have data. Explain p95 in your own words and identify which stage you’d investigate first.

## Tuesday, Nov 24 · Explain slowdowns and fallbacks · 3 hours

- [ ] **40 min — Follow a shop request.** Locate the cache lookup, queue wait, partner call, and cooldown. Note where each outcome becomes known.
- [ ] **95 min — Add the first diagnostic signals.** Start with partner status and duration, cache hit or miss, AI outcomes, and curation fallback reasons. Add queue wait and cooldowns if time permits. Use the `source` label consistently on custom request metrics.
- [ ] **45 min — Connect metrics and logs.** Write down which metric and log you’d open if recommendations got slower or returned fewer products. Revisit both questions with synthetic traffic on Thursday.

## Wednesday, Nov 25 · Track one wizard journey · 3 hours

- [ ] **40 min — Define four events.** Start with wizard started, wizard submitted, results shown, and product clicked. Write down when each event fires and which fields it needs.
- [ ] **100 min — Wire the funnel.** Add `/api/track`, connect the four events, and pass the session ID to `/api/recommend`. Keep session IDs in logs and use fixed event names in metrics.
- [ ] **40 min — Walk through one session.** Follow it in Loki and inspect the funnel counters in Prometheus. Move the results walkthrough to Thursday if fake providers are needed.

## Thursday, Nov 26 · Make monitoring repeatable · 8 hours

- [ ] **2 hr — Build the fake AI and shop adapters.** Start with one predictable response. Keep fake mode local and use the existing partner wrappers.
- [ ] **2 hr — Add two controlled scenarios.** Slow one stage and make the shop fail on demand. Run each scenario separately and predict which signals should change.
- [ ] **2 hr — Follow one request end to end.** Inspect its outcome, compare stage durations, and trace the request ID in Loki. Return to the signals you couldn’t inspect earlier.
- [ ] **1 hr — Try one k6 user.** Once fake mode works, generate a small amount of traffic and confirm that it appears with `source=k6`.
- [ ] **1 hr — Buffer.** Use it for fake-provider wiring, missing telemetry, or a blocked walkthrough.

## Friday, Nov 27 · Build a dashboard you can use · 8 hours

- [ ] **3 hr — Build four Grafana panels.** Show request rate, outcomes, p95 duration by stage, and recent recommendation errors. Write the question each panel answers.
- [ ] **2 hr — Explain a change.** Compare a normal run with a slow-shop run. Use Loki to explain one slow request. Use k6 for both runs if it’s ready.
- [ ] **1 hr — Add one panel and save the dashboard.** Pick the wizard funnel if its events are flowing, or partner health if that’s what you’ve been investigating. Save the dashboard JSON in the repo.
- [ ] **2 hr — Buffer and review.** Fix gaps in the path from the app to Grafana. Write a short note on what you can now diagnose and which signal you’d check first.

## If work carries over

Keep the local stack, request outcomes, stage timings, a repeatable run with fake providers, and the dashboard in that order. The browser funnel can move to the following week if those pieces need more time. Save alerts and larger k6 scenarios for after you can explain a dashboard change using the logs and metrics behind it.
