import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isTerminalEvent } from "../utils/pipe/events";
import { parseEvent } from "../utils/pipe/schema";
import { VIRTUAL_USERS } from "./config.js";

function verifyRecommendation(line: string): string {
    const [sid, encoded] = line.split(" ");
    if (!sid || !encoded) throw new Error("k6 did not capture a recommendation stream");

    const events = Buffer.from(encoded, "base64")
        .toString("utf8")
        .split("\n")
        .map(parseEvent)
        .filter((event) => event !== null);
    const final = events.at(-1);
    if (final?.type !== "result" || events.filter(isTerminalEvent).length !== 1) {
        throw new Error(`Expected one terminal result for session ${sid}`);
    }

    const [item] = final.items;
    if (
        final.failedPartners.length ||
        final.items.length !== 1 ||
        item.product.id !== "mock:notebook" ||
        item.product.price !== 150_000
    ) {
        throw new Error(
            `Expected Sarv's 150,000-toman notebook for session ${sid}. Use fake mode with MOCK_SCENARIO empty.`
        );
    }

    return sid;
}

const tempDir = mkdtempSync(join(tmpdir(), "byadet-k6-"));
const consolePath = join(tempDir, "response.log");

try {
    const run = spawnSync(
        "k6",
        ["run", "--quiet", "--log-format", "raw", "--console-output", consolePath, "loadtest/session.js"],
        { stdio: "inherit" }
    );

    if (run.error) throw run.error;
    if (run.status !== 0) {
        process.exitCode = run.status ?? 1;
    } else {
        const responses = readFileSync(consolePath, "utf8").split(/\r?\n/).filter(Boolean);
        if (responses.length !== VIRTUAL_USERS) {
            throw new Error(`Expected ${VIRTUAL_USERS} recommendation streams, received ${responses.length}`);
        }

        const sessionIds = new Set(responses.map(verifyRecommendation));
        if (sessionIds.size !== VIRTUAL_USERS) {
            throw new Error(`Expected ${VIRTUAL_USERS} distinct session IDs, received ${sessionIds.size}`);
        }

        console.log(`Verified ${sessionIds.size} successful recommendations for Sarv's 150,000-toman notebook.`);
        for (const sid of sessionIds) console.log(`Loki session ID ${sid}`);
    }
} catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
} finally {
    rmSync(tempDir, { recursive: true, force: true });
}
