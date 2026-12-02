import { mockProvidersEnabled } from "@/utils/mockProviders";
import { createRequestContext } from "@/utils/monitor/context";
import { metrics } from "@/utils/monitor/metrics";
import { observe } from "@/utils/monitor/telemetry";
import { encodeEvent, isTerminalEvent, type ErrorCode, type RecommendEvent } from "@/utils/pipe/events";
import { recommend } from "@/utils/pipe/recommend";
import { wizardSchema } from "@/utils/wizard/schema";
import { type NextRequest, NextResponse } from "next/server";

type AbortCause = "cancelled" | "timeout";
type Outcome = ErrorCode | "result" | "empty";

export function HEAD() {
    const enabled = mockProvidersEnabled();
    return new Response(null, {
        status: enabled ? 204 : 404,
        headers: { "cache-control": "no-store", "x-byadet-mock-providers": enabled ? "1" : "0" },
    });
}

export async function POST(request: NextRequest) {
    if (request.headers.get("x-traffic-source") === "k6" && !mockProvidersEnabled()) {
        return NextResponse.json({ error: "mock_providers_required" }, { status: 403 });
    }

    const body = await request.json().catch(() => null);
    const parsed = wizardSchema.safeParse(body);
    if (!parsed.success) {
        return NextResponse.json({ error: "invalid_payload", issues: parsed.error.issues }, { status: 400 });
    }

    const ctx = createRequestContext(request.headers);
    const start = performance.now();
    const { occasion } = parsed.data.occasion;
    const { relationship } = parsed.data.target;
    observe(() => ctx.log.info({ event: "recommend.start", occasion, relationship }));

    let recorded = false;
    const recordOutcome = (outcome: Outcome, result?: Extract<RecommendEvent, { type: "result" }>) => {
        if (recorded) return;
        recorded = true;

        const labels = { outcome, source: ctx.source };
        const seconds = (performance.now() - start) / 1000;
        const ms = Math.round(seconds * 1000);
        observe(() => metrics.recommendRequests.inc(labels));
        observe(() => metrics.requestDuration.observe(labels, seconds));

        if (outcome === "result" || outcome === "empty" || outcome === "cancelled") {
            const summary = result && { picks: result.items.length, failedPartners: result.failedPartners };
            observe(() => ctx.log.info({ event: "recommend.done", outcome, ms, ...summary }));
        } else {
            observe(() => ctx.log.error({ event: "recommend.failed", code: outcome, outcome, ms }));
        }
    };

    const timeoutMs = 32_000;
    const controller = new AbortController();
    let abortCause: AbortCause | undefined;
    const abort = (cause: AbortCause) => {
        if (abortCause) return;
        abortCause = cause;
        controller.abort(new Error(cause));
    };
    const onClientAbort = () => abort("cancelled");
    const timer = setTimeout(() => abort("timeout"), timeoutMs);
    const cleanup = () => {
        clearTimeout(timer);
        request.signal.removeEventListener("abort", onClientAbort);
    };

    request.signal.addEventListener("abort", onClientAbort, { once: true });
    if (request.signal.aborted) onClientAbort();

    try {
        let closed = false;
        const encoder = new TextEncoder();
        const stream = new ReadableStream<Uint8Array>({
            async start(sink) {
                let outcome: Outcome = "internal";
                let result: Extract<RecommendEvent, { type: "result" }> | undefined;
                const send = (event: RecommendEvent) => {
                    if (!closed) sink.enqueue(encoder.encode(encodeEvent(event)));
                };

                try {
                    send({ type: "start", timeoutMs });
                    for await (const event of recommend(parsed.data, controller.signal, ctx)) {
                        if (abortCause) {
                            send({ type: "error", code: abortCause });
                            return;
                        }
                        send(event);
                        if (isTerminalEvent(event)) {
                            if (event.type === "result") result = event;
                            outcome = event.type === "error" ? event.code : event.items.length ? "result" : "empty";
                            return;
                        }
                    }
                    send({ type: "error", code: abortCause ?? "internal" });
                } catch {
                    send({ type: "error", code: abortCause ?? "internal" });
                } finally {
                    cleanup();
                    recordOutcome(abortCause ?? outcome, result);
                    if (!closed) {
                        closed = true;
                        sink.close();
                    }
                }
            },
            cancel() {
                closed = true;
                onClientAbort();
                cleanup();
            },
        });

        return new Response(stream, {
            headers: {
                "content-type": "application/x-ndjson; charset=utf-8",
                "cache-control": "no-store",
                "x-accel-buffering": "no",
            },
        });
    } catch {
        cleanup();
        recordOutcome(abortCause ?? "internal");
        return NextResponse.json({ error: "مشکلی پیش اومده ، لطفا دوباره تلاش کنید" }, { status: 500 });
    }
}
