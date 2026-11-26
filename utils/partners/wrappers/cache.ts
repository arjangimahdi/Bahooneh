import { backgroundContext } from "../../monitor/context";
import { metrics } from "../../monitor/metrics";
import { abortOutcome, observe } from "../../monitor/telemetry";
import { httpStatus } from "../http";
import { PartnerId, Product } from "@/utils/pipe/types";
import { normaliseText } from "@/utils/text/normalise";
import { PartnerAdapter, PartnerError, SearchQuery } from "../types";

const DEFAULT_MAX_ENTRIES = 30;
const DEFAULT_TTL_MS = 30 * 60 * 1_000; // 30 minutes

interface CacheEntry {
    expiresAt: number;
    products: Product[];
}

interface CacheOptions {
    ttlMs?: number;
    maxEntries?: number;
}

const buildCacheKey = (q: SearchQuery, partner: PartnerId): string => {
    return `${partner}|${normaliseText(q.term)}|${q.minPrice}|${q.maxPrice}|${q.limit}`;
};

export function withCache(adapter: PartnerAdapter, options: CacheOptions): PartnerAdapter {
    const cache = new Map<string, CacheEntry>();

    return {
        ...adapter,
        async search(query: SearchQuery, signal: AbortSignal, ctx = backgroundContext) {
            const start = performance.now();
            const labels = { partner: adapter.id, source: ctx.source };
            const searchLog = (status: string, cacheHit: boolean, products: number) => ({
                event: "partner.search",
                partner: adapter.id,
                status,
                cacheHit,
                products,
                ms: Math.round(performance.now() - start),
            });
            const key = buildCacheKey(query, adapter.id);

            const entry = cache.get(key);
            if (entry) {
                if (entry.expiresAt > Date.now()) {
                    observe(() => metrics.cacheLookups.inc({ ...labels, result: "hit" }));
                    observe(() => ctx.log.info(searchLog("200", true, entry.products.length)));
                    return [...entry.products];
                } else {
                    cache.delete(key);
                }
            }

            observe(() => metrics.cacheLookups.inc({ ...labels, result: "miss" }));
            let products: Product[];
            try {
                products = await adapter.search(query, signal, ctx);
            } catch (error) {
                let status = "internal";
                if (signal.aborted) status = abortOutcome(signal);
                else if (error instanceof PartnerError) {
                    if (error.status === 0) status = "cooling";
                    else if (error.status === undefined) status = "unreachable";
                    else if (error.status >= 200 && error.status < 300) status = "bad_output";
                    else status = httpStatus(error.status);
                }
                observe(() => ctx.log.warn(searchLog(status, false, 0)));
                throw error;
            }
            observe(() => ctx.log.info(searchLog("200", false, products.length)));

            if (cache.size > (options.maxEntries ?? DEFAULT_MAX_ENTRIES)) {
                cache.delete(cache.keys().next().value as string);
            }

            cache.set(key, { products: [...products], expiresAt: Date.now() + (options.ttlMs ?? DEFAULT_TTL_MS) });

            return products;
        },
    };
}
