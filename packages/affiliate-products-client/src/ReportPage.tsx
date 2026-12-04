import { css } from '@emotion/react';
import {
	semanticColors,
	semanticSpacing,
	semanticTypography,
} from '@guardian/stand';
import { convertTypographyToEmotionStringStyle } from '@guardian/stand/utils';

const report = [
	{
		productMerchantUrl: 'https://www.amazon.co.uk/dp/B0CFXZG8WD',
		previous_price: '29.99',
		current_price: '43.95',
		previous_availability: 'in-stock',
		current_availability: 'in-stock',
		syncDate: '2026-11-24 12:08:39.633000 UTC',
	},
	{
		productMerchantUrl: 'https://www.amazon.co.uk/gp/product/B0G52CKKMT',
		previous_price: '8.35',
		current_price: '8.35',
		previous_availability: 'out-of-stock',
		current_availability: 'in-stock',
		syncDate: '2026-11-24 12:08:39.633000 UTC',
	},
];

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

const tableContainerStyles = css`
	overflow-x: auto;
`;

const tableStyles = css`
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

/** A report view populated with illustrative data until a reporting source is connected. */
export const ReportPage = () => (
	<section css={pageStyles} aria-labelledby="report-title">
		<h1 id="report-title" css={titleStyles}>
			Product price report
		</h1>
		<p css={descriptionStyles}>
			Sample data only; reporting is not connected yet.
		</p>
		<div css={tableContainerStyles}>
			<table css={tableStyles}>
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
					{report.map((item) => (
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
							<td>{item.syncDate}</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	</section>
);
