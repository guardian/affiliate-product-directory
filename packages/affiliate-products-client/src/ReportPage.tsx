import type { PriceReport, ReportChange } from '@common/price-report';
import {
	affectedArticles,
	countChanges,
	filterRecords,
	reportKeyDate,
} from '@common/price-report';
import { css } from '@emotion/react';
import {
	semanticColors,
	semanticSpacing,
	semanticTypography,
} from '@guardian/stand';
import { Button } from '@guardian/stand/Button';
import {
	Table,
	TableBody,
	TableCell,
	TableColumnHeader,
	TableHeader,
	TableRow,
} from '@guardian/stand/Table';
import { Tabs } from '@guardian/stand/Tabs';
import { convertTypographyToEmotionStringStyle } from '@guardian/stand/utils';
import { useEffect, useState } from 'react';
import { fetchReport, fetchReports } from './api/reports';
import type { ReportsState } from './api/reports';
import { ReportChangeFilter } from './ReportChanges';
import {
	countOf,
	ReportArticleGroups,
	ReportProductTable,
} from './ReportTables';
import { pageDescriptionStyles, PageMessage, ToolPage } from './ToolPage';

/**
 * The date in a report's key, such as "STAGE/price-report-DD-MM-YYYY.json", as a readable
 * date, or the key if it hasn't one.
 */
const extractDateFromReportKey = (key: string): string => {
	const date = reportKeyDate(key);
	if (!date) {
		return key;
	}
	return new Date(date).toLocaleDateString('en-GB', {
		year: 'numeric',
		month: 'long',
		day: 'numeric',
	});
};

const tableContainerStyles = css`
	overflow-x: auto;
	margin-bottom: ${semanticSpacing.stackLg};
`;

const backButtonStyles = css`
	margin-bottom: ${semanticSpacing.stackMd};
`;

const tabPanelStyles = css`
	padding-top: ${semanticSpacing.stackMd};
	padding-bottom: ${semanticSpacing.stackLg};
`;

type ReportsListProps = {
	reports: Array<{ key: string; size?: number; modified?: Date }>;
	onSelectReport: (key: string) => void;
};

const ReportsList = ({ reports, onSelectReport }: ReportsListProps) => (
	<>
		<p css={pageDescriptionStyles}>Select a report to view its details.</p>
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

const NoMatchingRecords = () => (
	<PageMessage level="information">
		None of this report’s records have the changes picked.
	</PageMessage>
);

const ArticlesPanel = ({
	report,
	filtered,
}: {
	report: PriceReport;
	/** Whether the report's records are only those with the changes picked. */
	filtered: boolean;
}) => {
	if (!report.articlesByProduct) {
		return (
			<PageMessage level="error">
				The articles couldn’t be loaded. Please try again later.
			</PageMessage>
		);
	}
	const articles = affectedArticles(report);
	if (articles.length === 0) {
		return (
			<PageMessage level="information">
				{filtered
					? 'None of the products with the changes picked are in an article.'
					: 'None of this report’s products are in an article.'}
			</PageMessage>
		);
	}
	return (
		<ReportArticleGroups
			articles={articles}
			composerUrls={report.composerUrls}
		/>
	);
};

type ReportDetailsProps = {
	reportKey: string;
	report: PriceReport;
	onBack: () => void;
};

const filterSummaryStyles = css`
	${convertTypographyToEmotionStringStyle(semanticTypography.bodySm)};
	margin: 0 0 ${semanticSpacing.stackMd};
	color: ${semanticColors.text.weak};
`;

const ReportDetails = ({ reportKey, report, onBack }: ReportDetailsProps) => {
	const [changes, setChanges] = useState<ReportChange[]>([]);
	const records = filterRecords(report.records, changes);
	const filtered = changes.length > 0;
	// The report as the tabs show it: just the records with the changes picked.
	const shownReport = { ...report, records };

	return (
		<>
			<Button
				css={backButtonStyles}
				variant="secondary"
				size="sm"
				onPress={onBack}
			>
				← Back to reports
			</Button>
			<p css={pageDescriptionStyles}>
				Report: <strong>{extractDateFromReportKey(reportKey)}</strong> (
				{countOf(report.records.length, 'record')}
				{report.articlesByProduct &&
					`, ${countOf(affectedArticles(report).length, 'article')}`}
				)
			</p>
			<ReportChangeFilter
				selected={changes}
				counts={countChanges(report.records)}
				onChange={setChanges}
			/>
			{filtered && (
				<p css={filterSummaryStyles} aria-live="polite">
					Showing {records.length} of {countOf(report.records.length, 'record')}
					{report.articlesByProduct &&
						`, in ${countOf(affectedArticles(shownReport).length, 'article')}`}
				</p>
			)}
			<Tabs>
				<Tabs.TabList aria-label="Report view">
					<Tabs.Tab id="products">Products</Tabs.Tab>
					<Tabs.Tab id="articles">Articles</Tabs.Tab>
				</Tabs.TabList>
				<Tabs.TabPanels>
					<Tabs.TabPanel id="products" cssOverrides={tabPanelStyles}>
						{records.length === 0 ? (
							<NoMatchingRecords />
						) : (
							<ReportProductTable
								records={records}
								articlesByProduct={report.articlesByProduct}
							/>
						)}
					</Tabs.TabPanel>
					<Tabs.TabPanel id="articles" cssOverrides={tabPanelStyles}>
						{records.length === 0 ? (
							<NoMatchingRecords />
						) : (
							<ArticlesPanel report={shownReport} filtered={filtered} />
						)}
					</Tabs.TabPanel>
				</Tabs.TabPanels>
			</Tabs>
		</>
	);
};

export const ReportPage = () => {
	const [reportsState, setReportsState] = useState<ReportsState>({
		status: 'loading',
	});
	const [selectedReportKey, setSelectedReportKey] = useState<
		string | undefined
	>();
	const [selectedReportData, setSelectedReportData] = useState<
		PriceReport | undefined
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
			setSelectedReportData(report);
		}
		setLoadingReport(false);
	};

	const handleBackToList = () => {
		setSelectedReportKey(undefined);
		setSelectedReportData(undefined);
	};

	return (
		<ToolPage id="report-title" title="Product price reports">
			{selectedReportKey && selectedReportData ? (
				<ReportDetails
					reportKey={selectedReportKey}
					report={selectedReportData}
					onBack={handleBackToList}
				/>
			) : (
				<>
					{reportsState.status === 'loading' && (
						<PageMessage level="information">Loading reports…</PageMessage>
					)}
					{reportsState.status === 'error' && (
						<PageMessage
							level="error"
							onRetry={() => {
								setReportsState({ status: 'loading' });
								const controller = new AbortController();
								void fetchReports(controller.signal).then(setReportsState);
							}}
						>
							Failed to load reports. Please try again later.
						</PageMessage>
					)}
					{reportsState.status === 'loaded' &&
						reportsState.reports.length === 0 && (
							<PageMessage level="information">
								No reports available yet.
							</PageMessage>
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
						<PageMessage level="information">
							Loading report details…
						</PageMessage>
					)}
				</>
			)}
		</ToolPage>
	);
};
