import type { OutOfStockProduct } from '@common/out-of-stock';
import { css } from '@emotion/react';
import { semanticSpacing } from '@guardian/stand';
import { Checkbox } from '@guardian/stand/Checkbox';
import {
	Table,
	TableBody,
	TableCell,
	TableColumnHeader,
	TableHeader,
	TableRow,
} from '@guardian/stand/Table';
import { useEffect, useState } from 'react';
import { fetchOutOfStock } from './api/outOfStock';
import type { OutOfStockState } from './api/outOfStock';
import { DateWithTime } from './DateWithTime';
import { formatDateTime } from './formatDate';
import { formatPriceWithCurrency } from './formatPrice';
import {
	countOf,
	numberStyles,
	productRowStyles,
	ProductWithArticles,
	tableContainerStyles,
	tableStyles,
} from './ReportTables';
import { pageDescriptionStyles, PageMessage, ToolPage } from './ToolPage';

const optionsStyles = css`
	margin-bottom: ${semanticSpacing.stackMd};
`;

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
				{products.map((product) => (
					<TableRow
						key={product.productMerchantUrl}
						id={product.productMerchantUrl}
						cssOverrides={productRowStyles}
					>
						<TableCell>
							<ProductWithArticles
								url={product.productMerchantUrl}
								articleUrls={articlesByProduct?.[product.productMerchantUrl]}
							/>
						</TableCell>
						<TableCell cssOverrides={numberStyles}>
							{product.price !== undefined && product.currency !== undefined
								? formatPriceWithCurrency(product.currency, product.price)
								: '—'}
						</TableCell>
						<TableCell cssOverrides={numberStyles}>{product.region}</TableCell>
						<TableCell cssOverrides={numberStyles}>
							{product.updatedAt !== undefined ? (
								<DateWithTime date={product.updatedAt} />
							) : (
								'—'
							)}
						</TableCell>
					</TableRow>
				))}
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
		<ToolPage id="out-of-stock-title" title="Out of stock products">
			{state.status === 'loading' && (
				<PageMessage level="information">
					Loading out of stock products…
				</PageMessage>
			)}
			{state.status === 'not-generated' && (
				<PageMessage level="information" onRetry={retry}>
					The out of stock products haven’t been worked out yet. They’re updated
					whenever a price changes, and at the latest after the daily price
					update around midday.
				</PageMessage>
			)}
			{state.status === 'error' && (
				<PageMessage level="error" onRetry={retry}>
					The out of stock products couldn’t be loaded. Please try again later.
				</PageMessage>
			)}
			{state.status === 'loaded' && (
				<OutOfStockContent
					{...state.outOfStock}
					showAll={showAll}
					onShowAllChange={setShowAll}
				/>
			)}
		</ToolPage>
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
			<p css={pageDescriptionStyles}>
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
				<PageMessage level="error">
					The articles couldn’t be loaded, so every out of stock product is
					shown.
				</PageMessage>
			)}
			{shown.length === 0 ? (
				<PageMessage level="information">
					{products.length === 0
						? 'No products are out of stock.'
						: 'None of the out of stock products are in an article.'}
				</PageMessage>
			) : (
				<OutOfStockTable
					products={shown}
					articlesByProduct={articlesByProduct}
				/>
			)}
		</>
	);
};
