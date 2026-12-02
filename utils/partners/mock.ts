import { t, type TKey } from "@/i18n";
import { MOCK_PRODUCT_IMAGE_PATH, type PartnerId } from "../pipe/types";
import { toWords } from "../text/normalise";
import { partnerFetchResponse } from "./http";
import type { PartnerAdapter } from "./types";

const rateLimitSarv = process.env.MOCK_SCENARIO === "shop_429";

interface MockListing {
    sku: string;
    title: TKey;
    price: number;
}

function createMockShop(id: PartnerId, catalog: readonly MockListing[]): PartnerAdapter {
    return {
        id,
        affiliateUrl: (product) => product.url,
        async search({ term, minPrice, maxPrice, limit }, signal, ctx) {
            signal.throwIfAborted();
            if (limit < 1 || minPrice > maxPrice) return [];
            if (rateLimitSarv && id === "mock") {
                await partnerFetchResponse(id, async () => new Response(null, { status: 429 }), { signal, ctx });
            }

            const searchWords = toWords(term);
            return catalog
                .filter(({ title, price }) => {
                    if (price < minPrice || price > maxPrice) return false;
                    const titleWords = toWords(t(title));
                    return searchWords.every((word) => titleWords.includes(word));
                })
                .slice(0, limit)
                .map(({ sku, title, price }) => ({
                    id: `${id}:${sku}`,
                    partner: id,
                    title: t(title),
                    imageUrl: MOCK_PRODUCT_IMAGE_PATH,
                    price,
                    url: `about:blank#${id}-${sku}`,
                    available: true,
                }));
        },
    };
}

export const mockShop = createMockShop("mock", [
    { sku: "notebook", title: "mockShop.notebook", price: 150_000 },
    { sku: "sketchbook", title: "mockShop.sketchbook", price: 480_000 },
    { sku: "water-bottle", title: "mockShop.waterBottle", price: 680_000 },
]);

export const mockMahoorShop = createMockShop("mockmahoor", [
    { sku: "grid-notebook", title: "mockShop.gridNotebook", price: 320_000 },
    { sku: "ceramic-mug", title: "mockShop.ceramicMug", price: 350_000 },
    { sku: "desk-lamp", title: "mockShop.deskLamp", price: 1_500_000 },
]);
