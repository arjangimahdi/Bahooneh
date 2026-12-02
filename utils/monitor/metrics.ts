import { collectDefaultMetrics, Counter, Histogram, Registry } from "prom-client";

function createMetrics() {
    const registry = new Registry();
    collectDefaultMetrics({ register: registry, prefix: "byadet_" });

    const recommendRequests = new Counter({
        name: "byadet_recommend_requests_total",
        help: "Recommend requests, by how they ended",
        labelNames: ["outcome", "source"] as const,
        registers: [registry],
    });

    const requestDuration = new Histogram({
        name: "byadet_request_duration_seconds",
        help: "Total time of a recommend request, in seconds",
        labelNames: ["outcome", "source"] as const,
        buckets: [1, 2, 5, 8, 12, 16, 20, 25, 30, 40],
        registers: [registry],
    });

    const stageDuration = new Histogram({
        name: "byadet_stage_duration_seconds",
        help: "Time of each pipeline stage, in seconds",
        labelNames: ["stage", "source"] as const,
        buckets: [0.1, 0.25, 0.5, 1, 2, 4, 6, 8, 12, 20],
        registers: [registry],
    });

    const aiRequests = new Counter({
        name: "byadet_ai_requests_total",
        help: "AI calls, by step and how they ended",
        labelNames: ["step", "outcome", "source"] as const,
        registers: [registry],
    });

    const partnerRequests = new Counter({
        name: "byadet_partner_requests_total",
        help: "Shop HTTP attempts and searches skipped during cooldown, by status",
        labelNames: ["partner", "status", "source"] as const,
        registers: [registry],
    });

    const partnerDuration = new Histogram({
        name: "byadet_partner_request_duration_seconds",
        help: "Time to receive headers for one shop HTTP attempt, in seconds",
        labelNames: ["partner", "source"] as const,
        buckets: [0.1, 0.25, 0.5, 1, 2, 4, 8],
        registers: [registry],
    });

    const cacheLookups = new Counter({
        name: "byadet_cache_lookups_total",
        help: "Shop cache lookups, hit or miss",
        labelNames: ["partner", "result", "source"] as const,
        registers: [registry],
    });

    const partnerCooldowns = new Counter({
        name: "byadet_partner_cooldowns_total",
        help: "Times a shop's cool-down door closed",
        labelNames: ["partner", "source"] as const,
        registers: [registry],
    });

    const limitWait = new Histogram({
        name: "byadet_limit_wait_seconds",
        help: "Time a shop search waited in the queue, in seconds",
        labelNames: ["partner", "source"] as const,
        buckets: [0, 0.1, 0.5, 1, 2, 4, 8],
        registers: [registry],
    });

    const candidates = new Histogram({
        name: "byadet_candidates",
        help: "Products per request: found, kept by filters, picked",
        labelNames: ["phase", "source"] as const,
        buckets: [0, 5, 10, 20, 30, 40, 60],
        registers: [registry],
    });

    const curationFallbacks = new Counter({
        name: "byadet_curation_fallbacks_total",
        help: "Times AI step 2 fell back to picks without reasons",
        labelNames: ["reason", "source"] as const,
        registers: [registry],
    });

    const funnelEvents = new Counter({
        name: "byadet_funnel_events_total",
        help: "Browser funnel events, by event name, wizard step or results state",
        labelNames: ["event", "source", "step", "state"] as const,
        registers: [registry],
    });

    const productClicks = new Counter({
        name: "byadet_product_clicks_total",
        help: "Affiliate product clicks, by partner and rationale availability",
        labelNames: ["partner", "hasRationale", "source"] as const,
        registers: [registry],
    });

    return {
        registry,
        recommendRequests,
        requestDuration,
        stageDuration,
        aiRequests,
        partnerRequests,
        partnerDuration,
        cacheLookups,
        partnerCooldowns,
        limitWait,
        candidates,
        curationFallbacks,
        funnelEvents,
        productClicks,
    };
}

type Metrics = ReturnType<typeof createMetrics>;

const globalForMetrics = globalThis as unknown as { byadetMetrics?: Metrics };

export const metrics = globalForMetrics.byadetMetrics ?? createMetrics();
globalForMetrics.byadetMetrics = metrics;
