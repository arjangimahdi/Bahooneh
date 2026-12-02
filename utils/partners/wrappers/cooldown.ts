import { backgroundContext } from "../../monitor/context";
import { metrics } from "../../monitor/metrics";
import { observe } from "../../monitor/telemetry";
import { PartnerAdapter, PartnerError } from "../types";

const DEFAULT_MAX_STRIKES = 3;
const DEFAULT_COOLDOWN_MS = 5 * 60 * 1_000;

interface CooldownOptions {
    maxStrikes?: number;
    cooldownMs?: number;
}

export function withCooldown(adapter: PartnerAdapter, options: CooldownOptions = {}): PartnerAdapter {
    const maxStrikes = options.maxStrikes ?? DEFAULT_MAX_STRIKES;
    const cooldownMs = options.cooldownMs ?? DEFAULT_COOLDOWN_MS;
    let strikes = 0;
    let cooldownUntil = 0;

    return {
        ...adapter,
        async search(query, signal, ctx = backgroundContext) {
            const labels = { partner: adapter.id, source: ctx.source };
            if (Date.now() < cooldownUntil) {
                observe(() => metrics.partnerRequests.inc({ ...labels, status: "cooling" }));
                throw new PartnerError("cooling down", adapter.id, 0);
            }

            try {
                const products = await adapter.search(query, signal, ctx);
                strikes = 0;
                return products;
            } catch (error) {
                if (error instanceof PartnerError && (error.status === 429 || error.status === 403)) {
                    strikes += 1;
                    if (strikes >= maxStrikes) {
                        const now = Date.now();
                        if (now >= cooldownUntil) {
                            observe(() => metrics.partnerCooldowns.inc(labels));
                            observe(() =>
                                ctx.log.warn({
                                    event: "partner.cooldown_opened",
                                    partner: adapter.id,
                                    strikes,
                                    cooldownSeconds: cooldownMs / 1000,
                                })
                            );
                        }
                        cooldownUntil = now + cooldownMs;
                        strikes = 0;
                    }
                }
                throw error;
            }
        },
    };
}
