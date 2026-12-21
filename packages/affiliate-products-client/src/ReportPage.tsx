import type { PriceReport } from '@common/price-report';
import { affectedArticles, reportKeyDate } from '@common/price-report';
import { css } from '@emotion/react';
import { semantic } from '@guardian/stand';
import { Button } from '@guardian/stand/Button';
import { InlineMessage } from '@guardian/stand/InlineMessage';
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
import {
	countOf,
	ReportArticleGroups,
	ReportProductTable,
} from './ReportTables';

const pageStyles = css`
	padding: ${semantic.spacing.stackLg} ${semantic.spacing.stackMd};
`;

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

const titleStyles = css`
	${convertTypographyToEmotionStringStyle(semantic.typography.headingMd)};
	margin: 0;
`;

const descriptionStyles = css`
	${convertTypographyToEmotionStringStyle(semantic.typography.bodySm)};
	margin: ${semantic.spacing.stackXxs} 0 ${semantic.spacing.stackLg};
	color: ${semantic.colors.text.weak};
`;

const messageStyles = css`
	display: grid;
	justify-items: start;
	gap: ${semantic.spacing.stackMd};
	max-width: 40rem;
	padding: ${semantic.spacing.stackMd} 0;
`;

const tableContainerStyles = css`
	overflow-x: auto;
	margin-bottom: ${semantic.spacing.stackLg};
`;

const backButtonStyles = css`
	margin-bottom: ${semantic.spacing.stackMd};
`;

const tabPanelStyles = css`
	padding-top: ${semantic.spacing.stackMd};
	padding-bottom: ${semantic.spacing.stackLg};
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

const ArticlesPanel = ({ report }: { report: PriceReport }) => {
	if (!report.articlesByProduct) {
		return (
			<div css={messageStyles}>
				<InlineMessage level="error">
					The articles couldn’t be loaded. Please try again later.
				</InlineMessage>
			</div>
		);
	}
	const articles = affectedArticles(report);
	if (articles.length === 0) {
		return (
			<div css={messageStyles}>
				<InlineMessage level="information">
					None of this report’s products are in an article.
				</InlineMessage>
			</div>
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

const ReportDetails = ({ reportKey, report, onBack }: ReportDetailsProps) => (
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
			{countOf(report.records.length, 'record')}
			{report.articlesByProduct &&
				`, ${countOf(affectedArticles(report).length, 'article')}`}
			)
		</p>
		<Tabs>
			<Tabs.TabList aria-label="Report view">
				<Tabs.Tab id="products">Products</Tabs.Tab>
				<Tabs.Tab id="articles">Articles</Tabs.Tab>
			</Tabs.TabList>
			<Tabs.TabPanels>
				<Tabs.TabPanel id="products" dangerouslyOverrideCss={tabPanelStyles}>
					<ReportProductTable
						records={report.records}
						articlesByProduct={report.articlesByProduct}
					/>
				</Tabs.TabPanel>
				<Tabs.TabPanel id="articles" dangerouslyOverrideCss={tabPanelStyles}>
					<ArticlesPanel report={report} />
				</Tabs.TabPanel>
			</Tabs.TabPanels>
		</Tabs>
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
		<section css={pageStyles} aria-labelledby="report-title">
			<h1 id="report-title" css={titleStyles}>
				Product price reports
			</h1>

			{selectedReportKey && selectedReportData ? (
				<ReportDetails
					reportKey={selectedReportKey}
					report={selectedReportData}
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
