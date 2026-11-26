import type { Logger } from "pino";
import { logger } from "./logger";

export type TrafficSource = "real" | "k6";

export interface RequestContext {
    requestId: string;
    sid: string;
    source: TrafficSource;
    log: Logger;
}

export function createRequestContext(headers: Headers): RequestContext {
    const requestId = crypto.randomUUID();
    const sid = headers.get("x-session-id")?.slice(0, 64) ?? "";
    const source: TrafficSource = headers.get("x-traffic-source") === "k6" ? "k6" : "real";
    return { requestId, sid, source, log: logger.child({ requestId, sid, source }) };
}

export const backgroundContext: RequestContext = {
    requestId: "none",
    sid: "",
    source: "real",
    log: logger,
};
