import { z } from 'zod';

export const DisableRequestSchema = z.object({
	productMerchantUrl: z.string(),
	// Only sent for a draft's product, which the directory may not have yet. The product is
	// then added to the directory, disabled, in this region.
	region: z.enum(['GB', 'US']).optional(),
});

export const EnableRequestSchema = z.object({
	productMerchantUrl: z.string(),
});

export type DisableRequest = z.infer<typeof DisableRequestSchema>;
export type EnableRequest = z.infer<typeof EnableRequestSchema>;
