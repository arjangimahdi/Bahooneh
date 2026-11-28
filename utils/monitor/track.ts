import type { TrackEvent } from "./trackEvent";

const SESSION_KEY = "byadet-tracking-session";

let sessionId: string | undefined;

export function getTrackingSessionId(): string | undefined {
    if (sessionId || typeof window === "undefined") return sessionId;

    try {
        sessionId = window.sessionStorage.getItem(SESSION_KEY) ?? undefined;
    } catch {}
    if (sessionId) return sessionId;

    try {
        sessionId = window.crypto?.randomUUID?.();
        if (sessionId) window.sessionStorage.setItem(SESSION_KEY, sessionId);
    } catch {}

    return sessionId;
}

type TrackArgs = {
    [Event in TrackEvent as Event["event"]]: Event["fields"] extends Record<string, never>
        ? [event: Event["event"]]
        : [event: Event["event"], fields: Event["fields"]];
}[TrackEvent["event"]];

export function track(...[event, fields]: TrackArgs): void {
    const sid = getTrackingSessionId();
    if (!sid) return;

    try {
        const body = new Blob([JSON.stringify({ event, fields: fields ?? {}, sid })], { type: "application/json" });
        try {
            if (navigator.sendBeacon?.("/api/track", body)) return;
        } catch {}
        void fetch("/api/track", { method: "POST", body, keepalive: true }).catch(() => {});
    } catch {}
}
