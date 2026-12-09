import type { QueryRecord } from '@common/price-report';
import { css } from '@emotion/react';
import {
	semanticColors,
	semanticSpacing,
	semanticTypography,
} from '@guardian/stand';
import { Button } from '@guardian/stand/Button';
import { InlineMessage } from '@guardian/stand/InlineMessage';
import { Link } from '@guardian/stand/Link';
import {
	Table,
	TableBody,
	TableCell,
	TableColumnHeader,
	TableHeader,
	TableRow,
} from '@guardian/stand/Table';
import { convertTypographyToEmotionStringStyle } from '@guardian/stand/utils';
import { useEffect, useState } from 'react';
import { fetchReport, fetchReports } from './api/reports';
import type { ReportsState } from './api/reports';

const pageStyles = css`
	padding: ${semanticSpacing.stackLg} ${semanticSpacing.stackMd};
`;

/**
 * Extract date from report key in format "STAGE/price-report-DD-MM-YYYY.json"
 * and format it as a readable date string
 */
const extractDateFromReportKey = (key: string): string => {
	const match = key.match(/price-report-(\d{2})-(\d{2})-(\d{4})\.json/);
	if (!match) {
		return key;
	}
	const [, day, month, year] = match;
	const date = new Date(`${year}-${month}-${day}`);
	return date.toLocaleDateString('en-GB', {
		year: 'numeric',
		month: 'long',
		day: 'numeric',
	});
};

const titleStyles = css`
	${convertTypographyToEmotionStringStyle(semanticTypography.headingCompactMd)};
	margin: 0;
`;

const descriptionStyles = css`
	${convertTypographyToEmotionStringStyle(semanticTypography.bodySm)};
	margin: ${semanticSpacing.stackXxs} 0 ${semanticSpacing.stackLg};
	color: ${semanticColors.text.weak};
`;

const messageStyles = css`
	display: grid;
	justify-items: start;
	gap: ${semanticSpacing.stackMd};
	max-width: 40rem;
	padding: ${semanticSpacing.stackMd} 0;
`;

const tableContainerStyles = css`
	overflow-x: auto;
	margin-bottom: ${semanticSpacing.stackLg};
`;

const recordTableStyles = css`
	width: 100%;
	min-width: 56rem;
`;

const numberColumnStyles = css`
	text-align: right;
	font-variant-numeric: tabular-nums;
	white-space: nowrap;
`;

const productLinkStyles = css`
	overflow-wrap: anywhere;
	color: ${semanticColors.text.link};
	text-decoration: none;

	&:hover {
		text-decoration: underline;
	}
`;

const backButtonStyles = css`
	margin-bottom: ${semanticSpacing.stackMd};
`;

type ReportsListProps = {
	reports: Array<{ key: string; size?: number; modified?: Date }>;
	onSelectReport: (key: string) => void;
};

const ReportsList = ({ reports, onSelectReport }: ReportsListProps) => (
	<>
		<p css={descriptionStyles}>Select a report to view its details.</p>
		<div css={tableContainerStyles}>
			<Table
				aria-label="Reports"
				columns={{
					sm: '1fr auto',
				}}
			>
				<TableHeader>
					<TableColumnHeader isRowHeader>Date</TableColumnHeader>
					<TableColumnHeader />
				</TableHeader>
				<TableBody>
					{reports.map((report) => (
						<TableRow id={report.key} key={report.key}>
							<TableCell>{extractDateFromReportKey(report.key)}</TableCell>
							<TableCell>
								<Button onPress={() => onSelectReport(report.key)}>
									View report
								</Button>
							</TableCell>
						</TableRow>
					))}
				</TableBody>
			</Table>
		</div>
	</>
);

type ReportDetailsProps = {
	reportKey: string;
	records: QueryRecord[];
	onBack: () => void;
};

const ReportDetails = ({ reportKey, records, onBack }: ReportDetailsProps) => (
	<>
		<Button
			css={backButtonStyles}
			variant="secondary"
			size="sm"
			onPress={onBack}
		>
			← Back to reports
		</Button>
		<p css={descriptionStyles}>
			Report: <strong>{extractDateFromReportKey(reportKey)}</strong> (
			{records.length} records)
		</p>
		<div css={tableContainerStyles}>
			<Table
				aria-label="Product price and availability changes"
				css={recordTableStyles}
				columns={{ sm: '1fr repeat(5, minmax(auto, 10rem))' }}
			>
				<TableHeader>
					<TableColumnHeader isRowHeader>Product</TableColumnHeader>
					<TableColumnHeader cssOverrides={numberColumnStyles}>
						Previous price
					</TableColumnHeader>
					<TableColumnHeader cssOverrides={numberColumnStyles}>
						Current price
					</TableColumnHeader>
					<TableColumnHeader cssOverrides={numberColumnStyles}>
						Previous availability
					</TableColumnHeader>
					<TableColumnHeader cssOverrides={numberColumnStyles}>
						Current availability
					</TableColumnHeader>
					<TableColumnHeader cssOverrides={numberColumnStyles}>
						Sync date
					</TableColumnHeader>
				</TableHeader>
				<TableBody>
					{records.map((item, index) => (
						<TableRow key={`${reportKey}-${index}`}>
							<TableCell>
								<Link
									css={productLinkStyles}
									href={item.productMerchantUrl}
									target="_blank"
									rel="noreferrer"
								>
									{item.productMerchantUrl}
								</Link>
							</TableCell>
							<TableCell cssOverrides={numberColumnStyles}>
								{item.previous_price}
							</TableCell>
							<TableCell cssOverrides={numberColumnStyles}>
								{item.current_price}
							</TableCell>
							<TableCell cssOverrides={numberColumnStyles}>
								{item.previous_availability}
							</TableCell>
							<TableCell cssOverrides={numberColumnStyles}>
								{item.current_availability}
							</TableCell>
							<TableCell cssOverrides={numberColumnStyles}>
								{typeof item.syncDate === 'string'
									? new Date(item.syncDate).toLocaleString()
									: new Date(item.syncDate).toLocaleString()}
							</TableCell>
						</TableRow>
					))}
				</TableBody>
			</Table>
		</div>
	</>
);

export const ReportPage = () => {
	const [reportsState, setReportsState] = useState<ReportsState>({
		status: 'loading',
	});
	const [selectedReportKey, setSelectedReportKey] = useState<
		string | undefined
	>();
	const [selectedReportData, setSelectedReportData] = useState<
		QueryRecord[] | undefined
	>();
	const [loadingReport, setLoadingReport] = useState(false);

	useEffect(() => {
		const controller = new AbortController();
		void fetchReports(controller.signal).then(setReportsState);
		return () => controller.abort();
	}, []);

	const handleSelectReport = async (key: string) => {
		setLoadingReport(true);
		setSelectedReportKey(key);
		const report = await fetchReport(key, new AbortController().signal);
		if (report) {
			setSelectedReportData(report.records);
		}
		setLoadingReport(false);
	};

	const handleBackToList = () => {
		setSelectedReportKey(undefined);
		setSelectedReportData(undefined);
	};

	return (
		<section css={pageStyles} aria-labelledby="report-title">
			<h1 id="report-title" css={titleStyles}>
				Product price reports
			</h1>

			{selectedReportKey && selectedReportData ? (
				<ReportDetails
					reportKey={selectedReportKey}
					records={selectedReportData}
					onBack={handleBackToList}
				/>
			) : (
				<>
					{reportsState.status === 'loading' && (
						<div css={messageStyles}>
							<InlineMessage level="information">
								Loading reports…
							</InlineMessage>
						</div>
					)}
					{reportsState.status === 'error' && (
						<div css={messageStyles}>
							<InlineMessage level="error">
								Failed to load reports. Please try again later.
							</InlineMessage>
							<Button
								size="sm"
								onPress={() => {
									setReportsState({ status: 'loading' });
									const controller = new AbortController();
									void fetchReports(controller.signal).then(setReportsState);
								}}
							>
								Try again
							</Button>
						</div>
					)}
					{reportsState.status === 'loaded' &&
						reportsState.reports.length === 0 && (
							<div css={messageStyles}>
								<InlineMessage level="information">
									No reports available yet.
								</InlineMessage>
							</div>
						)}
					{reportsState.status === 'loaded' &&
						reportsState.reports.length > 0 &&
						!loadingReport && (
							<ReportsList
								reports={reportsState.reports}
								onSelectReport={(key) => {
									void handleSelectReport(key);
								}}
							/>
						)}
					{loadingReport && (
						<div css={messageStyles}>
							<InlineMessage level="information">
								Loading report details…
							</InlineMessage>
						</div>
					)}
				</>
			)}
		</section>
	);
};
