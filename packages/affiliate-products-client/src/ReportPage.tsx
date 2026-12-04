import type { QueryRecord } from '@common/price-report';
import { css } from '@emotion/react';
import {
	semanticColors,
	semanticSpacing,
	semanticTypography,
} from '@guardian/stand';
import { Button } from '@guardian/stand/Button';
import { InlineMessage } from '@guardian/stand/InlineMessage';
import { convertTypographyToEmotionStringStyle } from '@guardian/stand/utils';
import { useEffect, useState } from 'react';
import { fetchReport, fetchReports } from './api/reports';
import type { ReportsState } from './api/reports';

const pageStyles = css`
	padding: ${semanticSpacing.stackLg} ${semanticSpacing.stackMd};
`;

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

const tableStyles = css`
	width: 100%;
	border-collapse: collapse;

	th,
	td {
		padding: ${semanticSpacing.stackSm};
		border-bottom: 1px solid ${semanticColors.border.weak};
		text-align: left;
	}

	th {
		${convertTypographyToEmotionStringStyle(semanticTypography.headingXs)};
		background-color: ${semanticColors.bg.raisedLevel2};
		color: ${semanticColors.text.weak};
	}

	td {
		${convertTypographyToEmotionStringStyle(semanticTypography.bodySm)};
	}
`;

const reportLinkStyles = css`
	color: ${semanticColors.text.link};
	text-decoration: none;
	cursor: pointer;

	&:hover {
		text-decoration: underline;
	}
`;

const recordTableStyles = css`
	width: 100%;
	min-width: 56rem;
	border-collapse: collapse;

	th,
	td {
		padding: ${semanticSpacing.stackSm};
		border-bottom: 1px solid ${semanticColors.border.weak};
		text-align: left;
	}

	th {
		${convertTypographyToEmotionStringStyle(semanticTypography.headingXs)};
		background-color: ${semanticColors.bg.raisedLevel2};
		color: ${semanticColors.text.weak};
	}

	td {
		${convertTypographyToEmotionStringStyle(semanticTypography.bodySm)};
	}

	td:not(:first-of-type) {
		white-space: nowrap;
	}
`;

const productLinkStyles = css`
	overflow-wrap: anywhere;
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
			<table css={tableStyles}>
				<caption css={descriptionStyles}>Available price reports</caption>
				<thead>
					<tr>
						<th scope="col">Report</th>
						<th scope="col">Size</th>
						<th scope="col">Last Modified</th>
						<th scope="col">Action</th>
					</tr>
				</thead>
				<tbody>
					{reports.map((report) => (
						<tr key={report.key}>
							<td>{report.key}</td>
							<td>
								{report.size ? `${(report.size / 1024).toFixed(2)} KB` : 'N/A'}
							</td>
							<td>
								{report.modified
									? new Date(report.modified).toLocaleString()
									: 'N/A'}
							</td>
							<td>
								<button
									css={reportLinkStyles}
									onClick={() => onSelectReport(report.key)}
									style={{ background: 'none', border: 'none', padding: 0 }}
								>
									View details
								</button>
							</td>
						</tr>
					))}
				</tbody>
			</table>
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
			Report: <strong>{reportKey}</strong> ({records.length} records)
		</p>
		<div css={tableContainerStyles}>
			<table css={recordTableStyles}>
				<caption css={descriptionStyles}>
					Product price and availability changes
				</caption>
				<thead>
					<tr>
						<th scope="col">Product</th>
						<th scope="col">Previous price</th>
						<th scope="col">Current price</th>
						<th scope="col">Previous availability</th>
						<th scope="col">Current availability</th>
						<th scope="col">Sync date</th>
					</tr>
				</thead>
				<tbody>
					{records.map((item) => (
						<tr key={item.productMerchantUrl}>
							<td>
								<a
									css={productLinkStyles}
									href={item.productMerchantUrl}
									target="_blank"
									rel="noreferrer"
								>
									{item.productMerchantUrl}
								</a>
							</td>
							<td>{item.previous_price}</td>
							<td>{item.current_price}</td>
							<td>{item.previous_availability}</td>
							<td>{item.current_availability}</td>
							<td>
								{typeof item.syncDate === 'string'
									? new Date(item.syncDate).toLocaleString()
									: new Date(item.syncDate).toLocaleString()}
							</td>
						</tr>
					))}
				</tbody>
			</table>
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
						reportsState.reports.length > 0 && (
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
