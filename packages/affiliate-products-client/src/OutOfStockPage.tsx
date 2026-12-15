import type { OutOfStockProduct } from '@common/out-of-stock';
import { css } from '@emotion/react';
import {
	semanticColors,
	semanticSpacing,
	semanticTypography,
} from '@guardian/stand';
import { Button } from '@guardian/stand/Button';
import { Checkbox } from '@guardian/stand/Checkbox';
import { InlineMessage } from '@guardian/stand/InlineMessage';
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
import { useEffect, useState } from 'react';
import { fetchOutOfStock } from './api/outOfStock';
import type { OutOfStockState } from './api/outOfStock';
import { currencySymbol } from './currency';
import { formatDate, formatDateTime } from './formatDate';
import { formatPrice } from './formatPrice';
import {
	countOf,
	numberStyles,
	ProductLink,
	productRowStyles,
	relatedListStyles,
	ReportArticleLink,
	tableContainerStyles,
	tableStyles,
} from './ReportTables';

const pageStyles = css`
	padding: ${semanticSpacing.stackLg} ${semanticSpacing.stackMd};
`;

const titleStyles = css`
	${convertTypographyToEmotionStringStyle(semanticTypography.headingCompactMd)};
	margin: 0;
`;

const descriptionStyles = css`
	${convertTypographyToEmotionStringStyle(semanticTypography.bodySm)};
	margin: ${semanticSpacing.stackXxs} 0 ${semanticSpacing.stackMd};
	color: ${semanticColors.text.weak};
`;

const optionsStyles = css`
	margin-bottom: ${semanticSpacing.stackMd};
`;

const messageStyles = css`
	display: grid;
	justify-items: start;
	gap: ${semanticSpacing.stackMd};
	max-width: 40rem;
	padding: ${semanticSpacing.stackMd} 0;
`;

const weakText = { color: semanticColors.text.weak };

const time = (timestamp: number) =>
	new Date(timestamp).toLocaleTimeString('en-GB', {
		hour: '2-digit',
		minute: '2-digit',
	});

/**
 * The out of stock products in Stand's table, a row for each, with the articles each is in
 * listed under it, as in a price report.
 */
const OutOfStockTable = ({
	products,
	articlesByProduct,
}: {
	products: OutOfStockProduct[];
	articlesByProduct?: Record<string, string[]>;
}) => (
	<div css={tableContainerStyles}>
		<Table
			aria-label="Out of stock products"
			css={tableStyles}
			columns={{ sm: 'minmax(0, 1fr) 8rem 5rem 8rem' }}
		>
			<TableHeader>
				<TableColumnHeader isRowHeader>Product</TableColumnHeader>
				<TableColumnHeader cssOverrides={numberStyles}>
					Last price
				</TableColumnHeader>
				<TableColumnHeader cssOverrides={numberStyles}>
					Region
				</TableColumnHeader>
				<TableColumnHeader cssOverrides={numberStyles}>
					Last priced
				</TableColumnHeader>
			</TableHeader>
			<TableBody>
				{products.map((product) => {
					const articleUrls = articlesByProduct?.[product.productMerchantUrl];
					return (
						<TableRow
							key={product.productMerchantUrl}
							id={product.productMerchantUrl}
							cssOverrides={productRowStyles}
						>
							<TableCell>
								<ProductLink url={product.productMerchantUrl} />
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
							<TableCell cssOverrides={numberStyles}>
								{product.price !== undefined && product.currency !== undefined
									? `${currencySymbol(product.currency)}${formatPrice(product.price)}`
									: '—'}
							</TableCell>
							<TableCell cssOverrides={numberStyles}>
								{product.region}
							</TableCell>
							<TableCell cssOverrides={numberStyles}>
								{product.updatedAt !== undefined ? (
									<time
										dateTime={new Date(product.updatedAt).toISOString()}
										title={formatDateTime(product.updatedAt)}
									>
										{formatDate(product.updatedAt)}
									</time>
								) : (
									'—'
								)}
							</TableCell>
						</TableRow>
					);
				})}
			</TableBody>
		</Table>
	</div>
);

/**
 * Every product in the directory that's out of stock now, as the pricing table has it,
 * rather than as of a day's report. Just those in articles, unless asked for the rest.
 */
export const OutOfStockPage = () => {
	const [state, setState] = useState<OutOfStockState>({ status: 'loading' });
	const [showAll, setShowAll] = useState(false);

	useEffect(() => {
		const controller = new AbortController();
		void fetchOutOfStock(controller.signal).then(setState);
		return () => controller.abort();
	}, []);

	const retry = () => {
		setState({ status: 'loading' });
		void fetchOutOfStock(new AbortController().signal).then(setState);
	};

	return (
		<section css={pageStyles} aria-labelledby="out-of-stock-title">
			<h1 id="out-of-stock-title" css={titleStyles}>
				Out of stock products
			</h1>
			{state.status === 'loading' && (
				<div css={messageStyles}>
					<InlineMessage level="information">
						Loading out of stock products…
					</InlineMessage>
				</div>
			)}
			{state.status === 'error' && (
				<div css={messageStyles}>
					<InlineMessage level="error">
						The out of stock products couldn’t be loaded. Please try again
						later.
					</InlineMessage>
					<Button size="sm" onPress={retry}>
						Try again
					</Button>
				</div>
			)}
			{state.status === 'loaded' && (
				<OutOfStockContent
					{...state.outOfStock}
					showAll={showAll}
					onShowAllChange={setShowAll}
				/>
			)}
		</section>
	);
};

const OutOfStockContent = ({
	products,
	articlesByProduct,
	readAt,
	showAll,
	onShowAllChange,
}: {
	products: OutOfStockProduct[];
	articlesByProduct?: Record<string, string[]>;
	readAt: number;
	showAll: boolean;
	onShowAllChange: (showAll: boolean) => void;
}) => {
	const inArticles = products.filter(
		(product) =>
			(articlesByProduct?.[product.productMerchantUrl]?.length ?? 0) > 0,
	);
	const articleCount = new Set(
		inArticles.flatMap(
			(product) => articlesByProduct?.[product.productMerchantUrl] ?? [],
		),
	).size;
	const notInArticles = products.length - inArticles.length;
	// Without the articles, there's no telling which products are in one, so all are shown.
	const shown = !articlesByProduct || showAll ? products : inArticles;

	return (
		<>
			<p css={descriptionStyles}>
				Every product in the directory that’s out of stock now, as of{' '}
				<time
					dateTime={new Date(readAt).toISOString()}
					title={formatDateTime(readAt)}
				>
					{time(readAt)}
				</time>
				: {countOf(products.length, 'product')}
				{articlesByProduct &&
					`, ${countOf(inArticles.length, 'product')} in ${countOf(articleCount, 'article')}`}
				. Those in the most articles are first.
			</p>
			{articlesByProduct ? (
				notInArticles > 0 && (
					<div css={optionsStyles}>
						<Checkbox isSelected={showAll} onChange={onShowAllChange}>
							Show the {countOf(notInArticles, 'product')} in no articles
						</Checkbox>
					</div>
				)
			) : (
				<div css={messageStyles}>
					<InlineMessage level="error">
						The articles couldn’t be loaded, so every out of stock product is
						shown.
					</InlineMessage>
				</div>
			)}
			{shown.length === 0 ? (
				<div css={messageStyles}>
					<InlineMessage level="information">
						{products.length === 0
							? 'No products are out of stock.'
							: 'None of the out of stock products are in an article.'}
					</InlineMessage>
				</div>
			) : (
				<OutOfStockTable
					products={shown}
					articlesByProduct={articlesByProduct}
				/>
			)}
		</>
	);
};
