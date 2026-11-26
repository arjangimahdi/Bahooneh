import pino, { type Logger, type TransportTargetOptions } from "pino";

const isDev = process.env.NODE_ENV === "development";
const level = process.env.LOG_LEVEL || "info";
const lokiUrl = process.env.LOKI_URL;

const REDACT_FIELDS = ["freeText", "footballTeam", "term", "search_term", "authorization"];

function createLogger(): Logger {
    const targets: TransportTargetOptions[] = [
        isDev
            ? {
                  target: "pino-pretty",
                  level,
                  options: { colorize: true, translateTime: "SYS:HH:MM:ss", ignore: "pid,hostname" },
              }
            : { target: "pino/file", level, options: { destination: 1 } },
    ];

    if (lokiUrl) {
        targets.push({
            target: "pino-loki",
            level,
            options: {
                host: lokiUrl,
                labels: { app: "byadet", env: process.env.NODE_ENV ?? "development" },
                propsToLabels: ["source"],
                batching: { interval: 1 },
                silenceErrors: false,
            },
        });
    }

    return pino({
        level,
        base: { app: "byadet" },
        redact: { paths: [...REDACT_FIELDS, ...REDACT_FIELDS.map((field) => `*.${field}`)], censor: "[Redacted]" },
        transport: { targets },
    });
}

const globalForLogger = globalThis as unknown as { byadetLogger?: Logger };

export const logger = globalForLogger.byadetLogger ?? createLogger();
globalForLogger.byadetLogger = logger;
