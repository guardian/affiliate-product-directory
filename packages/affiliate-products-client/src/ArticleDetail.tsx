import type { Article, LinkCounts } from '@common/tool-models';
import { css } from '@emotion/react';
import { semantic } from '@guardian/stand';
import { AlertBanner } from '@guardian/stand/AlertBanner';
import { Link } from '@guardian/stand/Link';
import { LinkButton } from '@guardian/stand/LinkButton';
import { Typography } from '@guardian/stand/Typography';
import {
	convertTypographyToEmotionStringStyle,
	from,
} from '@guardian/stand/utils';
import { sectionCurrency } from './currency';
import { formatDate } from './formatDate';
import { SkimlinksIcon } from './icons';
import { ProductList } from './ProductList';
import {
	priceGapCount,
	priceGapThreshold,
	retailersUsed,
} from './productStats';
import { describeSection } from './sections';
import { skimlinksUrl } from './skimlinksUrl';
import { accent, wrappingBannerStyles, wrappingBannerTheme } from './style';

const weakText = { color: semantic.colors.text.weak };

// The article's details and its links beside its products, then a bar
// of links to the article in other tools.
const columnsStyles = css`
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	background-color: ${semantic.colors.bg.base};

	${from.lg} {
		grid-template-columns: minmax(16rem, 1fr) minmax(0, 3fr);
	}
`;

const columnStyles = css`
	min-width: 0;
	padding: ${semantic.spacing.stackMd};
	border-bottom: 1px solid ${semantic.colors.border.weak};

	${from.lg} {
		border-bottom: none;
		border-right: 1px solid ${semantic.colors.border.weak};

		&:last-of-type {
			border-right: none;
		}
	}
`;

// The banners about the article's prices, spaced apart.
const bannersStyles = css`
	display: grid;
	gap: ${semantic.spacing.stackXs};
`;

const skimlinksMarkStyles = css`
	display: inline-flex;
	width: 12px;
	height: 12px;
	margin-left: ${semantic.spacing.stackXxs};
	vertical-align: -1px;
	color: ${semantic.colors.text.weak};

	svg {
		width: 100%;
		height: 100%;
		fill: currentColor;
	}
`;

const retailersStyles = css`
	margin: 0;
	padding-left: ${semantic.spacing.stackMd};
`;

// Each heading after the first in a column starts a new part of it.
const headingStyles = css`
	${convertTypographyToEmotionStringStyle(semantic.typography.headingXs)};
	margin: ${semantic.spacing.stackLg} 0 ${semantic.spacing.stackXs};
	text-transform: uppercase;
	color: ${semantic.colors.text.weak};

	&:first-child {
		margin-top: 0;
	}
`;

const fieldsStyles = css`
	margin: 0;

	dt {
		${convertTypographyToEmotionStringStyle(semantic.typography.bodyXs)};
		margin: ${semantic.spacing.stackSm} 0 ${semantic.spacing.stackXxs};
		text-transform: uppercase;
		color: ${semantic.colors.text.weak};
	}

	dt:first-of-type {
		margin-top: 0;
	}

	dd {
		${convertTypographyToEmotionStringStyle(semantic.typography.bodySm)};
		margin: 0;
		color: ${semantic.colors.text.strong};
		overflow-wrap: anywhere;
	}
`;

const headlineStyles = css`
	&& {
		${convertTypographyToEmotionStringStyle(semantic.typography.bodyBoldLg)};
	}
`;

const pathStyles = css`
	padding: 1px ${semantic.spacing.stackXxs};
	border-radius: ${semantic.radius.cornerSm};
	background-color: ${semantic.colors.bg.raisedLevel1};
	font-family: inherit;
`;

// Two by two, to fit the narrow column.
const statsStyles = css`
	display: grid;
	grid-template-columns: 1fr 1fr;
	gap: 1px;
	margin: 0;
	border: 1px solid ${semantic.colors.border.weak};
	border-radius: ${semantic.radius.cornerSm};
	overflow: hidden;
	background-color: ${semantic.colors.border.weak};
`;

const statStyles = css`
	padding: ${semantic.spacing.stackXs} ${semantic.spacing.stackSm};
	background-color: ${semantic.colors.bg.base};
`;

const statLabelStyles = css`
	margin-top: ${semantic.spacing.stackXxs};
	text-transform: uppercase;
`;

const actionBarStyles = css`
	display: flex;
	flex-wrap: wrap;
	gap: ${semantic.spacing.stackXs};
	padding: ${semantic.spacing.stackSm} ${semantic.spacing.stackMd};
	border-top: 1px solid ${accent.tintBorder};
	background-color: ${accent.tint};
`;

const Stat = ({ value, label }: { value: string; label: string }) => (
	<div css={statStyles}>
		<Typography element="div" variant="bodyBoldMd">
			{value}
		</Typography>
		<Typography
			element="div"
			variant="bodyXs"
			theme={weakText}
			dangerouslyOverrideCss={statLabelStyles}
		>
			{label}
		</Typography>
	</div>
);

/** A link to the article in another tool, disabled if there isn't one. */
const ActionLink = ({
	href,
	primary = false,
	children,
}: {
	href?: string;
	primary?: boolean;
	children: string;
}) => (
	<LinkButton
		href={href}
		isDisabled={!href}
		target="_blank"
		rel="noreferrer"
		variant={primary ? 'primary' : 'secondary'}
		size="sm"
		icon="open_in_new"
	>
		{children}
	</LinkButton>
);

const formatShare = (part: number, total: number) =>
	total === 0 ? '—' : `${Math.round((part / total) * 100)}%`;

/**
 * The external links in the article's body, counted as the Affiliate Link Counter
 * bookmarklet counts them, with the share of them that are affiliate links.
 */
const LinkCountStats = ({ counts }: { counts: LinkCounts | undefined }) => {
	if (!counts) {
		return (
			<Typography element="p" variant="bodySm" theme={weakText}>
				The links couldn’t be counted.
			</Typography>
		);
	}
	const { amazon, skimlinks, other } = counts;
	return (
		<div css={statsStyles}>
			<Stat value={String(amazon)} label="Amazon link count" />
			<Stat value={String(skimlinks)} label="Skimlinks link count" />
			<Stat value={String(other)} label="Other external link count" />
			<Stat
				value={formatShare(amazon + skimlinks, amazon + skimlinks + other)}
				label="Affiliate share"
			/>
		</div>
	);
};

/** An open article's details and links, its products with their retailer links, and actions. */
export const ArticleDetail = ({
	id,
	article,
}: {
	id: string;
	article: Article;
}) => {
	const retailers = retailersUsed(article);
	const gaps = priceGapCount(article);
	const { webUrl } = article;
	// A draft isn't in CAPI yet, so its links can only be counted once it's published.
	const csvUrl =
		webUrl &&
		`/api/links.csv?${new URLSearchParams({
			path: article.id,
		}).toString()}`;

	return (
		<div id={id}>
			<div css={columnsStyles}>
				<section css={columnStyles}>
					{(article.livePricing || article.products.length > 0) && (
						<div css={bannersStyles}>
							{article.livePricing && (
								<AlertBanner
									level="success"
									showIcon={true}
									icon="update"
									theme={wrappingBannerTheme}
									dangerouslyOverrideCss={wrappingBannerStyles}
								>
									Live pricing is enabled.
								</AlertBanner>
							)}
							{!article.livePricing && article.products.length > 0 && (
								<AlertBanner
									level="warning"
									showIcon={true}
									icon="update_disabled"
									theme={wrappingBannerTheme}
									dangerouslyOverrideCss={wrappingBannerStyles}
								>
									<span>
										Live pricing is disabled. You can enable live pricing within{' '}
										{article.composerUrl ? (
											<Link
												href={article.composerUrl}
												target="_blank"
												rel="noreferrer"
												typography="bodySm"
											>
												Composer
											</Link>
										) : (
											'Composer'
										)}
										.
									</span>
								</AlertBanner>
							)}
							{gaps > 0 && (
								<AlertBanner
									level="warning"
									showIcon={true}
									icon="warning"
									theme={wrappingBannerTheme}
									dangerouslyOverrideCss={wrappingBannerStyles}
								>
									<span>
										{gaps === 1 ? '1 link has' : `${gaps} links have`} a Current
										price {Math.round(priceGapThreshold * 100)}% or more away
										from the article’s.
									</span>
								</AlertBanner>
							)}
						</div>
					)}
					<h4 css={headingStyles}>Links</h4>
					{webUrl ? (
						<LinkCountStats counts={article.linkCounts} />
					) : (
						<Typography element="p" variant="bodySm" theme={weakText}>
							The links are counted once the article is published.
						</Typography>
					)}
					<h4 css={headingStyles}>Article</h4>
					<dl css={fieldsStyles}>
						<dt>Headline</dt>
						<dd css={headlineStyles}>{article.webTitle}</dd>
						<dt>Byline</dt>
						<dd>{article.byline ?? '—'}</dd>
						<dt>Section</dt>
						<dd>
							{describeSection(article.sectionId).name} ({article.sectionId})
						</dd>
						<dt>Path</dt>
						<dd>
							{webUrl ? (
								<Link
									href={webUrl}
									target="_blank"
									rel="noreferrer"
									typography="bodySm"
								>
									<code css={pathStyles}>/{article.id}</code>
								</Link>
							) : (
								<code css={pathStyles}>/{article.id}</code>
							)}
						</dd>
						<dt>Published</dt>
						<dd>
							{article.webPublicationDate
								? formatDate(article.webPublicationDate)
								: 'Not yet published'}
						</dd>
						{article.lastModified && (
							<>
								<dt>Last modified</dt>
								<dd>{formatDate(article.lastModified)}</dd>
							</>
						)}
						<dt>Retailers used</dt>
						<dd>
							{retailers.length > 0 ? (
								<ul css={retailersStyles}>
									{retailers.map(({ retailer, links, skimlinks }) => (
										<li key={retailer}>
											{retailer} ({links})
											{skimlinks && (
												<span
													css={skimlinksMarkStyles}
													title="Links go through Skimlinks"
													aria-label="Links go through Skimlinks"
													role="img"
												>
													<SkimlinksIcon />
												</span>
											)}
										</li>
									))}
								</ul>
							) : (
								'—'
							)}
						</dd>
					</dl>
				</section>

				<section css={columnStyles}>
					<h4 css={headingStyles}>Products ({article.products.length})</h4>
					<ProductList
						products={article.products}
						articleCurrency={sectionCurrency(article.sectionId)}
					/>
				</section>
			</div>

			<div css={actionBarStyles}>
				<ActionLink href={article.composerUrl} primary={true}>
					Open in Composer
				</ActionLink>
				<ActionLink href={webUrl}>Live site</ActionLink>
				<ActionLink href={article.ophanUrl}>Ophan</ActionLink>
				<ActionLink
					href={webUrl && skimlinksUrl(webUrl, article.webPublicationDate)}
				>
					Skimlinks
				</ActionLink>
				{/* The bookmarklet's CSV of the external links in the article's body. */}
				<LinkButton
					href={csvUrl}
					isDisabled={!csvUrl}
					download
					variant="secondary"
					size="sm"
					icon="download"
				>
					Download CSV
				</LinkButton>
			</div>
		</div>
	);
};
