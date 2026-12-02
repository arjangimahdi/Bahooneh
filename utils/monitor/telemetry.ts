import type { RequestContext } from "./context";
import { metrics } from "./metrics";

export function observe(write: () => void): void {
    try {
        write();
    } catch {}
}

export function abortOutcome(signal: AbortSignal): "timeout" | "cancelled" {
    const reason: unknown = signal.reason;
    return reason instanceof Error && (reason.name === "TimeoutError" || reason.message === "timeout")
        ? "timeout"
        : "cancelled";
}

export function recordAiOutcome(ctx: RequestContext, step: "intents" | "curation", outcome: string, start: number) {
    const ms = Math.round(performance.now() - start);
    observe(() => metrics.aiRequests.inc({ step, outcome, source: ctx.source }));
    if (outcome === "ok" || outcome === "cancelled") {
        observe(() => ctx.log.info({ event: "ai.done", step, outcome, ms }));
    } else {
        observe(() => ctx.log.error({ event: "ai.failed", step, kind: outcome, ms }));
    }
}
