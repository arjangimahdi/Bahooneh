import { timingSafeEqual } from "node:crypto";
import { metrics } from "@/utils/monitor/metrics";

const isAuthorized = (header: string | null): boolean => {
    const token = process.env.METRICS_TOKEN;
    if (!token || !header) return false;
    const given = Buffer.from(header);
    const expected = Buffer.from(`Bearer ${token}`);
    return given.length === expected.length && timingSafeEqual(given, expected);
};

export async function GET(request: Request) {
    if (!isAuthorized(request.headers.get("authorization"))) {
        return new Response("Not found", { status: 404 });
    }
    return new Response(await metrics.registry.metrics(), {
        headers: { "content-type": metrics.registry.contentType },
    });
}
