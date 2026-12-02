import { mockProvidersEnabled } from "../mockProviders";
import { digikala } from "./digikala";
import { mockMahoorShop, mockShop } from "./mock";
import type { PartnerAdapter } from "./types";
import { withCache } from "./wrappers/cache";
import { withCooldown } from "./wrappers/cooldown";
import { withLimit } from "./wrappers/limit";

const adapters = mockProvidersEnabled() ? [mockShop, mockMahoorShop] : [digikala];

export const partners: PartnerAdapter[] = adapters.map((adapter) =>
    withCache(withCooldown(withLimit(adapter)), { maxEntries: 30, ttlMs: 30 * 60_000 })
);

export const byId = new Map(partners.map((p) => [p.id, p]));
