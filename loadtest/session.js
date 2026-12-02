import { check } from "k6";
import { SharedArray } from "k6/data";
import encoding from "k6/encoding";
import exec from "k6/execution";
import http from "k6/http";
import { VIRTUAL_USERS } from "./config.js";

export const options = {
    scenarios: {
        recommendations: { executor: "per-vu-iterations", vus: VIRTUAL_USERS, iterations: 1 },
    },
    thresholds: { checks: ["rate==1"] },
};

const port = __ENV.BYADET_PORT || "3000";
if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
    throw new Error("BYADET_PORT must be a valid local port number");
}

const endpoint = `http://127.0.0.1:${port}/api/recommend`;
const personas = new SharedArray("wizard personas", () => JSON.parse(open("./personas.json")));
if (personas.length !== VIRTUAL_USERS) {
    throw new Error(`Expected ${VIRTUAL_USERS} wizard profiles, found ${personas.length}`);
}

export default function runRecommendation() {
    const wizard = personas[exec.scenario.iterationInTest];
    const sid = crypto.randomUUID();
    const headers = { "x-traffic-source": "k6", "x-session-id": sid };
    const preflight = http.head(endpoint, { headers, redirects: 0, timeout: "20s" });
    const fakeMode = check(preflight, {
        "BYadet is running with MOCK_PROVIDERS=1": (response) =>
            response.status === 204 && response.headers["X-Byadet-Mock-Providers"] === "1",
    });
    if (!fakeMode) return;

    const response = http.post(endpoint, JSON.stringify(wizard), {
        headers: { ...headers, "content-type": "application/json" },
        redirects: 0,
        timeout: "45s",
    });
    const receivedStream = check(response, {
        "recommendation returned HTTP 200": (result) => result.status === 200,
        "recommendation returned NDJSON": (result) =>
            result.headers["Content-Type"]?.startsWith("application/x-ndjson"),
    });
    if (receivedStream) console.log(`${sid} ${encoding.b64encode(response.body)}`);
}
