import type { AffectedArticle, QueryRecord } from '@common/price-report';
import { countProducts } from '@common/price-report';
import { css, Global } from '@emotion/react';
import { semantic } from '@guardian/stand';
import { Badge } from '@guardian/stand/Badge';
import { Favicon } from '@guardian/stand/Favicon';
import type { FaviconTheme } from '@guardian/stand/Favicon';
import { Link } from '@guardian/stand/Link';
import {
	Table,
	TableBody,
	TableCell,
	TableColumnHeader,
	TableHeader,
	TableRow,
} from '@guardian/stand/Table';
import { Typography } from '@guardian/stand/Typography';
import { convertTypographyToEmotionStringStyle } from '@guardian/stand/utils';
import { ArticleLink, articleLinksStyles } from './ArticleRow';
import { formatDate, formatDateTime } from './formatDate';
import { ComposerIcon, LiveSiteIcon } from './icons';
import { describeSection } from './sections';
import { accent, sectionBadgeStyles } from './style';

export const countOf = (count: number, noun: string) =>
	`${count} ${noun}${count === 1 ? '' : 's'}`;

const weakText = { color: semantic.colors.text.weak };

const tableContainerStyles = css`
	overflow-x: auto;
`;

const tableStyles = css`
	width: 100%;
	min-width: 56rem;
`;

// Stand centres a row's cells. A product's articles make its row taller, so its cells are
// lined up with the first line instead, level with the product's link.
const productRowStyles = css`
	align-items: baseline;
`;

// The page is what scrolls, so the jumps between the index and the articles glide only
// while they're shown: the article list's jump to the top for a new page stays instant.
// Not for readers who've asked for less motion.
const smoothScrollStyles = css`
	@media (prefers-reduced-motion: no-preference) {
		html {
			scroll-behavior: smooth;
		}
	}
`;

const numberStyles = css`
	text-align: right;
	font-variant-numeric: tabular-nums;
	white-space: nowrap;
`;

const linkStyles = css`
	overflow-wrap: anywhere;
	color: ${semantic.colors.text.link};
	text-decoration: none;

	&:hover {
		text-decoration: underline;
	}
`;

// The articles under a product, or the products under an article.
const relatedListStyles = css`
	${convertTypographyToEmotionStringStyle(semantic.typography.bodySm)};
	display: grid;
	gap: ${semantic.spacing.stackXxs};
	margin: ${semantic.spacing.stackXs} 0 0;
	padding: 0;
	list-style: none;
`;

// Each article is its heading over its table of products, as each product is over its
// retailers in an article's ProductList. The space between them tells one from the next.
const articleStyles = css`
	margin-bottom: ${semantic.spacing.stackLg};
`;

// The article, its links to other tools, then how many of its products changed.
const articleHeaderStyles = css`
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	column-gap: ${semantic.spacing.stackSm};
	row-gap: ${semantic.spacing.stackXxs};
	margin-bottom: ${semantic.spacing.stackXs};
`;

// Bigger and bolder than the rows below, so each article stands out from its table.
// Jumped to from the index, it stops a little below the top of the page.
const articleHeadingStyles = css`
	${convertTypographyToEmotionStringStyle(semantic.typography.bodyBoldMd)};
	margin: 0;
	scroll-margin-top: ${semantic.spacing.stackMd};
`;

// The tool's favicon, sized to the link beside it and in the other icons' colour.
const toolIconTheme: FaviconTheme = {
	size: '100%',
	color: { background: semantic.colors.text.weak },
	typography: {
		font: {
			fontFamily: "'GH Guardian Headline'",
			fontWeight: '700',
			fontSize: '0.625rem',
			fontStyle: 'normal',
			lineHeight: '1',
		},
	},
};

// Like the other icons, it turns the accent colour when its link is hovered.
const toolIconStyles = css`
	a:hover > & {
		background-color: ${accent.strong};
	}
`;

const backToIndexStyles = css`
	${convertTypographyToEmotionStringStyle(semantic.typography.bodySm)};
	margin-left: auto;
`;

const indexStyles = css`
	margin-bottom: ${semantic.spacing.stackLg};
	scroll-margin-top: ${semantic.spacing.stackMd};
`;

/** An article on the live site, from its CAPI ID. */
const liveUrl = (articleUrl: string) =>
	`https://www.theguardian.com/${articleUrl}`;

/** The tool's article list, showing just this article, as a search for it does. */
const toolUrl = (articleUrl: string) =>
	`/?${new URLSearchParams({ path: articleUrl }).toString()}`;

// The index of the articles, which each article's heading links back to.
const indexId = 'report-article-index';

/** The ID of an article's heading, for the index to link to. */
const articleAnchorId = (index: number) => `report-article-${index}`;

/**
 * An article in a price report, which knows only its CAPI ID: its section's badge, as on
 * the dashboard's rows, then the ID linking to the article on the live site, or with
 * anchorId, to that element on this page. In the size of the text around it.
 */
const ReportArticleLink = ({
	articleUrl,
	anchorId,
}: {
	articleUrl: string;
	anchorId?: string;
}) => {
	// A CAPI ID starts with the article's section, such as thefilter/2026/dec/01/….
	const section = describeSection(articleUrl.split('/')[0] ?? '');
	return (
		<span>
			<Badge
				size="xs"
				dangerouslyOverrideCss={sectionBadgeStyles(section.colour)}
			>
				{section.name}
			</Badge>
			{anchorId ? (
				<Link css={linkStyles} href={`#${anchorId}`}>
					{articleUrl}
				</Link>
			) : (
				<Link
					css={linkStyles}
					href={liveUrl(articleUrl)}
					target="_blank"
					rel="noreferrer"
				>
					{articleUrl}
				</Link>
			)}
		</span>
	);
};

const ProductLink = ({ url }: { url: string }) => (
	<Link css={linkStyles} href={url} target="_blank" rel="noreferrer">
		{url}
	</Link>
);

/**
 * A report's records in Stand's table, a row for each. Given the articles each product is
 * in, they're listed under the product.
 */
export const ReportProductTable = ({
	records,
	articlesByProduct,
	label = 'Product price and availability changes',
}: {
	records: QueryRecord[];
	/** Left out if they couldn't be read, or for an article's own products. */
	articlesByProduct?: Record<string, string[]>;
	label?: string;
}) => (
	<div css={tableContainerStyles}>
		<Table
			aria-label={label}
			css={tableStyles}
			// The sync date is just a date, such as 9 Dec 2026, so its column is narrower.
			columns={{ sm: 'minmax(0, 1fr) repeat(4, minmax(auto, 10rem)) 7rem' }}
		>
			<TableHeader>
				<TableColumnHeader isRowHeader>Product</TableColumnHeader>
				<TableColumnHeader dangerouslyOverrideCss={numberStyles}>
					Previous price
				</TableColumnHeader>
				<TableColumnHeader dangerouslyOverrideCss={numberStyles}>
					Current price
				</TableColumnHeader>
				<TableColumnHeader dangerouslyOverrideCss={numberStyles}>
					Previous availability
				</TableColumnHeader>
				<TableColumnHeader dangerouslyOverrideCss={numberStyles}>
					Current availability
				</TableColumnHeader>
				<TableColumnHeader dangerouslyOverrideCss={numberStyles}>
					Sync date
				</TableColumnHeader>
			</TableHeader>
			<TableBody>
				{records.map((record, index) => {
					const articleUrls = articlesByProduct?.[record.productMerchantUrl];
					return (
						// By index, as a product can be in a report more than once.
						<TableRow
							key={index}
							id={index}
							dangerouslyOverrideCss={productRowStyles}
						>
							<TableCell>
								<ProductLink url={record.productMerchantUrl} />
								{articleUrls &&
									(articleUrls.length > 0 ? (
										<ul css={relatedListStyles}>
											{articleUrls.map((articleUrl) => (
												<li key={articleUrl}>
													<ReportArticleLink articleUrl={articleUrl} />
												</li>
											))}
										</ul>
									) : (
										<Typography element="div" variant="bodyXs" theme={weakText}>
											In no articles
										</Typography>
									))}
							</TableCell>
							<TableCell dangerouslyOverrideCss={numberStyles}>
								{record.previous_price}
							</TableCell>
							<TableCell dangerouslyOverrideCss={numberStyles}>
								{record.current_price}
							</TableCell>
							<TableCell dangerouslyOverrideCss={numberStyles}>
								{record.previous_availability}
							</TableCell>
							<TableCell dangerouslyOverrideCss={numberStyles}>
								{record.current_availability}
							</TableCell>
							<TableCell dangerouslyOverrideCss={numberStyles}>
								{/* As the lists show a date, with its time on hover. */}
								<time
									dateTime={record.syncDate}
									title={formatDateTime(record.syncDate)}
								>
									{formatDate(record.syncDate)}
								</time>
							</TableCell>
						</TableRow>
					);
				})}
			</TableBody>
		</Table>
	</div>
);

/**
 * An index of the articles in Stand's table, each with how many of its products changed,
 * linking down the page to its products.
 */
const ReportArticleIndex = ({ articles }: { articles: AffectedArticle[] }) => (
	<div id={indexId} css={[tableContainerStyles, indexStyles]}>
		<Table
			aria-label="Index of the articles with changed products"
			css={tableStyles}
			columns={{ sm: 'minmax(0, 1fr) 10rem' }}
		>
			<TableHeader>
				<TableColumnHeader isRowHeader>Article</TableColumnHeader>
				<TableColumnHeader dangerouslyOverrideCss={numberStyles}>
					Changed products
				</TableColumnHeader>
			</TableHeader>
			<TableBody>
				{articles.map(({ articleUrl, records }, index) => (
					<TableRow key={articleUrl} id={articleUrl}>
						<TableCell>
							<ReportArticleLink
								articleUrl={articleUrl}
								anchorId={articleAnchorId(index)}
							/>
						</TableCell>
						<TableCell dangerouslyOverrideCss={numberStyles}>
							{countProducts(records)}
						</TableCell>
					</TableRow>
				))}
			</TableBody>
		</Table>
	</div>
);

/**
 * The articles with products in a report: an index of them, then each as a heading over
 * its changed products, in the same table as the report's products.
 */
export const ReportArticleGroups = ({
	articles,
	composerUrls,
}: {
	articles: AffectedArticle[];
	/** By CAPI ID, for the articles that have one. */
	composerUrls?: Record<string, string>;
}) => (
	<>
		<Global styles={smoothScrollStyles} />
		<ReportArticleIndex articles={articles} />
		{articles.map(({ articleUrl, records }, index) => (
			<div key={articleUrl} css={articleStyles}>
				<div css={articleHeaderStyles}>
					<h2 id={articleAnchorId(index)} css={articleHeadingStyles}>
						<ReportArticleLink articleUrl={articleUrl} />
					</h2>
					{/* The same links as on an article's row in the list. */}
					<div css={articleLinksStyles}>
						<ArticleLink
							href={composerUrls?.[articleUrl]}
							name="View in Composer"
							icon={<ComposerIcon />}
						/>
						<ArticleLink
							href={liveUrl(articleUrl)}
							name="View on Live site"
							icon={<LiveSiteIcon />}
						/>
						<ArticleLink
							href={toolUrl(articleUrl)}
							name="View in the article list"
							icon={
								<Favicon
									letter="F"
									theme={toolIconTheme}
									dangerouslyOverrideCss={toolIconStyles}
								/>
							}
						/>
					</div>
					<Typography variant="bodySm" theme={weakText}>
						{countOf(countProducts(records), 'changed product')}
					</Typography>
					<Link href={`#${indexId}`} dangerouslyOverrideCss={backToIndexStyles}>
						↑ Back to index
					</Link>
				</div>
				<ReportProductTable
					records={records}
					label={`Changed products in ${articleUrl}`}
				/>
			</div>
		))}
	</>
);
