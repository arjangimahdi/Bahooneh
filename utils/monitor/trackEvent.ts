import { z } from "zod";
import { PARTNER_IDS } from "@/utils/pipe/types";
import { WIZARD_STEPS } from "@/utils/wizard/options";

const session = { sid: z.uuidv4() };
const emptyFields = z.strictObject({});

export const trackEventSchema = z.discriminatedUnion("event", [
    z.strictObject({ ...session, event: z.literal("wizard_started"), fields: emptyFields }),
    z.strictObject({
        ...session,
        event: z.literal("wizard_step_completed"),
        fields: z.strictObject({ step: z.enum(WIZARD_STEPS) }),
    }),
    z.strictObject({ ...session, event: z.literal("wizard_submitted"), fields: emptyFields }),
    z.strictObject({
        ...session,
        event: z.literal("results_viewed"),
        fields: z.strictObject({ state: z.enum(["results", "few", "empty"]), count: z.int().nonnegative() }),
    }),
    z.strictObject({
        ...session,
        event: z.literal("product_clicked"),
        fields: z
            .strictObject({
                partner: z.enum(PARTNER_IDS),
                position: z.int().positive(),
                hasRationale: z.boolean(),
                productId: z
                    .string()
                    .max(128)
                    .regex(/^[a-z]+:[a-zA-Z0-9._+-]+$/),
            })
            .refine(({ partner, productId }) => productId.startsWith(`${partner}:`)),
    }),
]);

export type TrackEvent = z.infer<typeof trackEventSchema>;
