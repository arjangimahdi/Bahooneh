import type { Intent } from "../ai/query";

export const PARTNER_IDS = ["digikala", "snapshop", "mock", "mockmahoor"] as const;
export type PartnerId = (typeof PARTNER_IDS)[number];

export const MOCK_PRODUCT_IMAGE_PATH = "/mock-product-placeholder.png";

export interface Product {
    id: string;
    partner: PartnerId;
    title: string;
    imageUrl: string | null;
    price: number;
    url: string;
    rating?: number;
    reviewCount?: number;
    available: boolean;
    category?: string;
}

export interface ResultItem {
    product: Product;
    affiliateUrl: string;
    rationale: string;
}

export interface Candidate {
    intent: Intent;
    product: Product;
}

export interface OutcomeResults {
    candidates: Candidate[];
    failedPartners: PartnerId[];
}
