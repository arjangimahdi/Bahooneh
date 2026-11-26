import { backgroundContext, type RequestContext } from "../monitor/context";
import { metrics } from "../monitor/metrics";
import { abortOutcome, observe } from "../monitor/telemetry";
import type { PartnerId } from "../pipe/types";
import { PartnerError } from "./types";

export const RETRY_DELAY_MS = 800;

export const BROWSER_HEADERS = {
    accept: "application/json, text/plain, */*",
    "accept-language": "fa-IR,fa;q=0.9,en;q=0.8",
    "user-agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36",
};

export interface PartnerFetchOptions {
    signal?: AbortSignal;
    headers?: Record<string, string>;
    ctx?: RequestContext;
}

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
        signal?.throwIfAborted();
        const onAbort = () => {
            clearTimeout(timer);
            reject(signal?.reason);
        };
        const timer = setTimeout(() => {
            signal?.removeEventListener("abort", onAbort);
            resolve();
        }, ms);
        signal?.addEventListener("abort", onAbort, { once: true });
    });
}

export function httpStatus(status: number): string {
    if (status === 403 || status === 429) return String(status);
    if (status >= 500) return "5xx";
    if (status >= 400) return "4xx";
    return status >= 200 && status < 300 ? "200" : "other_http";
}

export async function partnerFetchJson(
    partner: PartnerId,
    url: string,
    { signal, headers, ctx = backgroundContext }: PartnerFetchOptions
): Promise<unknown> {
    const send = async () => {
        signal?.throwIfAborted();
        const start = performance.now();
        const labels = { partner, source: ctx.source };
        let status = "unreachable";
        try {
            const response = await fetch(url, { signal, headers, cache: "no-store" });
            status = httpStatus(response.status);
            return response;
        } catch (error) {
            if (signal?.aborted) {
                status = abortOutcome(signal);
                throw error;
            }
            throw new PartnerError("unreachable", partner, undefined, error);
        } finally {
            observe(() => metrics.partnerRequests.inc({ ...labels, status }));
            observe(() => metrics.partnerDuration.observe(labels, (performance.now() - start) / 1000));
        }
    };

    let res = await send();
    if (res.status === 429 || res.status >= 500) {
        await sleep(RETRY_DELAY_MS, signal);
        observe(() => ctx.log.info({ event: "partner.retry", partner, status: httpStatus(res.status) }));
        res = await send();
    }

    if (!res.ok) throw new PartnerError("request failed", partner, res.status);

    try {
        return await res.json();
    } catch (error) {
        if (signal?.aborted) throw error;
        throw new PartnerError("not JSON", partner, res.status, error);
    }
}
