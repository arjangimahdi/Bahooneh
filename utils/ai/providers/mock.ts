import { t } from "@/i18n";
import { sleep } from "../../sleep";
import { LLMError, type GenerateOptions, type StructuredLLM } from "../provider";

const SLOW_CURATION_MS = 5_000;
const slowCuration = process.env.MOCK_SCENARIO === "slow_ai";

export const mockLLM: StructuredLLM = {
    id: "mock",
    async generate<T>({ task, schema, signal }: GenerateOptions<T>): Promise<T> {
        signal?.throwIfAborted();
        if (slowCuration && task.kind === "curation") await sleep(SLOW_CURATION_MS, signal);

        const output =
            task.kind === "intents"
                ? {
                      recipient_label: t("mockAI.recipientLabel"),
                      intents: [{ search_term: t("mockAI.searchTerm"), category_hint: "stationery" }],
                  }
                : {
                      picks: task.candidateCount > 0 ? [{ ref: 1, rationale: t("mockAI.rationale") }] : [],
                  };

        const parsed = schema.safeParse(output);
        if (!parsed.success) throw new LLMError("mock AI output failed schema validation", "bad_output", parsed.error);
        return parsed.data;
    },
};
