import { createRequestContext } from "@/utils/monitor/context";
import { metrics } from "@/utils/monitor/metrics";
import { observe } from "@/utils/monitor/telemetry";
import { trackEventSchema } from "@/utils/monitor/trackEvent";

export async function POST(request: Request) {
    const body = await request.json().catch(() => null);
    const parsed = trackEventSchema.safeParse(body);
    if (!parsed.success) {
        return Response.json({ error: "invalid_track_event" }, { status: 400 });
    }

    const { event, fields, sid } = parsed.data;
    const headers = new Headers(request.headers);
    headers.set("x-session-id", sid);
    const ctx = createRequestContext(headers);

    observe(() =>
        metrics.funnelEvents.inc({
            event,
            source: ctx.source,
            ...(event === "wizard_step_completed" && { step: fields.step }),
            ...(event === "results_viewed" && { state: fields.state }),
        })
    );
    if (event === "product_clicked") {
        observe(() =>
            metrics.productClicks.inc({
                source: ctx.source,
                partner: fields.partner,
                hasRationale: String(fields.hasRationale),
            })
        );
    }
    observe(() => ctx.log.info({ event: "track", name: event, ...fields }));

    return new Response(null, { status: 204 });
}
