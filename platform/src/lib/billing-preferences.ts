import { z } from "zod";

export const billingPreferencesPatchSchema = z.object({
  preferences: z.object({
    quotaWarningEmail: z.boolean(),
  }).strict(),
}).strict();

export type BillingPreferencesPatch = z.infer<typeof billingPreferencesPatchSchema>;
