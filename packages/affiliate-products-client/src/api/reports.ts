import type { PriceReport } from '@common/price-report';

export type PriceReportFile = {
	key: string;
	size?: number;
	modified?: Date;
};

export type ReportsState =
	| { status: 'loading' }
	| { status: 'loaded'; reports: PriceReportFile[] }
	| { status: 'error' };

/**
 * Fetches the list of all available price reports
 */
export const fetchReports = async (
	signal: AbortSignal,
): Promise<ReportsState> => {
	try {
		const response = await fetch('/api/price-reports', { signal });

		if (response.status === 401) {
			return { status: 'error' };
		}
		if (!response.ok) {
			return { status: 'error' };
		}

		const reports = (await response.json()) as PriceReportFile[];
		return { status: 'loaded', reports };
	} catch (error) {
		if (error instanceof DOMException && error.name === 'AbortError') {
			return { status: 'loading' };
		}
		console.error('Error fetching price reports:', error);
		return { status: 'error' };
	}
};

/**
 * Fetches a specific price report by key
 */
export const fetchReport = async (
	key: string,
	signal: AbortSignal,
): Promise<PriceReport | undefined> => {
	try {
		const response = await fetch(
			`/api/price-reports/${encodeURIComponent(key)}`,
			{
				signal,
			},
		);

		if (!response.ok) {
			return undefined;
		}

		return (await response.json()) as PriceReport;
	} catch (error) {
		if (error instanceof DOMException && error.name === 'AbortError') {
			return undefined;
		}
		console.error(`Error fetching price report ${key}:`, error);
		return undefined;
	}
};
