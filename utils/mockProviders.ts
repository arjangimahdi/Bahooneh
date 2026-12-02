const enabled = process.env.MOCK_PROVIDERS === "1";

export function mockProvidersEnabled(): boolean {
    if (enabled && process.env.NODE_ENV === "production") {
        throw new Error("MOCK_PROVIDERS=1 is unavailable in production");
    }

    return enabled;
}
