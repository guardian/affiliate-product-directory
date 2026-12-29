import type { Availability } from '@common/models';

/** How a product's availability is shown in the lists and reports. */
export const availabilityLabels: Record<Availability, string> = {
	'in-stock': 'In stock',
	'out-of-stock': 'Out of stock',
	'pre-order': 'Pre-order',
};
