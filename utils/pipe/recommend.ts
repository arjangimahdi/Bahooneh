import { observe } from "../monitor/telemetry";
import { curate, type CuratePick } from "../ai/curate";
import { LLMError } from "../ai/provider";
import { getLLMOutput } from "../ai/query";
import { byId, partners } from "../partners/shops";
import type { WizardPayload } from "../wizard/schema";
import type { ErrorCode, RecommendEvent } from "./events";
import { fetchCandidates } from "./fetchCandidates";
import { applyHardFilters } from "./filters";
import type { ResultItem } from "./types";
import { metrics } from "../monitor/metrics";
import { RequestContext } from "../monitor/context";

const toErrorCode = (error: unknown, signal: AbortSignal): ErrorCode => {
    if (signal.aborted) return "timeout";
    if (error instanceof LLMError) return "ai_unavailable";
    return "internal";
};

const toResultItems = (picks: readonly CuratePick[]): ResultItem[] =>
    picks.map(({ candidate: { product }, rationale }) => ({
        product,
        rationale,
        affiliateUrl: byId.get(product.partner)?.affiliateUrl(product) ?? product.url,
    }));

async function timed<T>(ctx: RequestContext, stage: string, run: () => Promise<T> | T): Promise<T> {
    const start = performance.now();
    try {
        return await run();
    } finally {
        const seconds = (performance.now() - start) / 1000;
        observe(() => metrics.stageDuration.observe({ stage, source: ctx.source }, seconds));
        observe(() => ctx.log.info({ event: "stage.done", stage, ms: Math.round(seconds * 1000) }));
    }
}

export async function* recommend(
    payload: WizardPayload,
    signal: AbortSignal,
    ctx: RequestContext
): AsyncGenerator<RecommendEvent> {
    try {
        yield { type: "stage", stage: "understanding" };
        const { recipient_label, intents } = await timed(ctx, "ai_intents", () => getLLMOutput(payload, signal, ctx));
        signal.throwIfAborted();

        yield {
            type: "stage",
            stage: "ideating",
            categoryCount: intents.length,
            recipientLabel: recipient_label,
        };

        yield { type: "stage", stage: "fetching", partners: partners.map((p) => p.id) };
        const { candidates, failedPartners } = await timed(ctx, "shops", () =>
            fetchCandidates({ budget: payload.budget, intents, partners, signal, ctx })
        );
        observe(() => metrics.candidates.observe({ phase: "found", source: ctx.source }, candidates.length));

        for (const partner of failedPartners) {
            yield { type: "partner_failed", partner };
        }

        yield { type: "stage", stage: "filtering", candidateCount: candidates.length };
        const filtered = await timed(ctx, "filters", () => applyHardFilters(candidates, payload, ctx));
        observe(() => metrics.candidates.observe({ phase: "kept", source: ctx.source }, filtered.length));

        yield { type: "stage", stage: "assembling" };
        const picks = await timed(ctx, "ai_curation", () =>
            curate({ payload, candidates: filtered, recipientLabel: recipient_label, signal }, ctx)
        );
        observe(() => metrics.candidates.observe({ phase: "picked", source: ctx.source }, picks.length));

        yield { type: "result", items: toResultItems(picks), failedPartners };
    } catch (error) {
        yield { type: "error", code: toErrorCode(error, signal) };
    }
}
