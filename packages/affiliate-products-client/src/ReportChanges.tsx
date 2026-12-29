import { isAvailability } from '@common/models';
import type { QueryRecord, ReportChange } from '@common/price-report';
import {
	availabilityChange,
	priceChange,
	priceChangeFraction,
	reportChanges,
} from '@common/price-report';
import { css } from '@emotion/react';
import { semantic } from '@guardian/stand';
import { Icon } from '@guardian/stand/Icon';
import type { IconProps } from '@guardian/stand/Icon';
import { TableCell } from '@guardian/stand/Table';
import { convertTypographyToEmotionStringStyle } from '@guardian/stand/utils';
import type { ReactNode } from 'react';
import { availabilityLabels } from './availability';
import { reportChangeAccents, visuallyHidden } from './style';

/** How each change is shown: in its cell, and as an option in the filter. */
export const reportChangeDisplay: Record<
	ReportChange,
	{
		/** For the filter's option. */
		name: string;
		/** For the marked cell, read by screen readers. */
		description: string;
		symbol: NonNullable<IconProps['symbol']>;
		accent: (typeof reportChangeAccents)[keyof typeof reportChangeAccents];
	}
> = {
	'price-increase': {
		name: 'Price increases',
		description: 'Price increase',
		symbol: 'arrow_upward',
		accent: reportChangeAccents.worse,
	},
	'price-decrease': {
		name: 'Price decreases',
		description: 'Price decrease',
		symbol: 'arrow_downward',
		accent: reportChangeAccents.better,
	},
	'now-in-stock': {
		name: 'Now in stock',
		description: 'Now in stock',
		symbol: 'check_circle',
		accent: reportChangeAccents.better,
	},
	'now-out-of-stock': {
		name: 'Now out of stock',
		description: 'Now out of stock',
		symbol: 'remove_shopping_cart',
		accent: reportChangeAccents.worse,
	},
};

const numberStyles = css`
	text-align: right;
	font-variant-numeric: tabular-nums;
	white-space: nowrap;
`;

// What it was, once it's changed: quieter than what it is now.
const previousStyles = css`
	${numberStyles};
	color: ${semantic.colors.text.weak};
`;

const changedCellStyles = (change: ReportChange) => css`
	${numberStyles};
	background-color: ${reportChangeDisplay[change].accent.tint};
	color: ${reportChangeDisplay[change].accent.text};
`;

const changedValueStyles = css`
	display: inline-flex;
	align-items: center;
	gap: ${semantic.spacing.stackXxs};
	font-weight: 700;
`;

const percentageStyles = css`
	${convertTypographyToEmotionStringStyle(semantic.typography.bodyXs)};
	display: block;
`;

const missingStyles = css`
	color: ${semantic.colors.text.weak};
`;

/** A changed value with its change's icon, and the change for screen readers. */
const ChangedValue = ({
	change,
	children,
}: {
	change: ReportChange;
	children: ReactNode;
}) => (
	<span
		css={changedValueStyles}
		title={reportChangeDisplay[change].description}
	>
		<Icon
			symbol={reportChangeDisplay[change].symbol}
			size="xs"
			fill={reportChangeDisplay[change].accent.text}
		/>
		<span css={visuallyHidden}>
			{reportChangeDisplay[change].description}:{' '}
		</span>
		{children}
	</span>
);

const Missing = () => <span css={missingStyles}>—</span>;

/** A price's change as a percentage, such as "+25%" or "−12.5%". */
const formatPercentage = (fraction: number) => {
	const percentage = Math.abs(fraction * 100);
	// To a whole number, unless that would round a small change away.
	const rounded =
		percentage < 1 ? percentage.toFixed(1) : Math.round(percentage).toString();
	return `${fraction > 0 ? '+' : '−'}${rounded}%`;
};

/**
 * A record's previous and current prices, as a table's two cells. A price that went up is
 * marked in red, and one that went down in green, with how far it moved.
 */
export const PriceCells = ({ record }: { record: QueryRecord }) => {
	const change = priceChange(record);
	const fraction = priceChangeFraction(record);
	return (
		<>
			<TableCell
				dangerouslyOverrideCss={change ? previousStyles : numberStyles}
			>
				{record.previous_price ?? <Missing />}
			</TableCell>
			{change ? (
				<TableCell dangerouslyOverrideCss={changedCellStyles(change)}>
					<div>
						<ChangedValue change={change}>{record.current_price}</ChangedValue>
						{fraction !== undefined && (
							<span css={percentageStyles}>{formatPercentage(fraction)}</span>
						)}
					</div>
				</TableCell>
			) : (
				<TableCell dangerouslyOverrideCss={numberStyles}>
					{record.current_price ?? <Missing />}
				</TableCell>
			)}
		</>
	);
};

/** An availability as the product list shows it, or as given if it isn't one of those. */
const AvailabilityName = ({ availability }: { availability: string | null }) =>
	availability === null ? (
		<Missing />
	) : (
		<>
			{isAvailability(availability)
				? availabilityLabels[availability]
				: availability}
		</>
	);

/**
 * A record's previous and current availability, as a table's two cells. A product that
 * went out of stock is marked in red, and one that came into stock in green.
 */
export const AvailabilityCells = ({ record }: { record: QueryRecord }) => {
	const change = availabilityChange(record);
	return (
		<>
			<TableCell
				dangerouslyOverrideCss={change ? previousStyles : numberStyles}
			>
				<AvailabilityName availability={record.previous_availability} />
			</TableCell>
			{change ? (
				<TableCell dangerouslyOverrideCss={changedCellStyles(change)}>
					<ChangedValue change={change}>
						<AvailabilityName availability={record.current_availability} />
					</ChangedValue>
				</TableCell>
			) : (
				<TableCell dangerouslyOverrideCss={numberStyles}>
					<AvailabilityName availability={record.current_availability} />
				</TableCell>
			)}
		</>
	);
};

const filterStyles = css`
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: ${semantic.spacing.stackXs};
	margin-bottom: ${semantic.spacing.stackMd};
`;

const filterLabelStyles = css`
	${convertTypographyToEmotionStringStyle(semantic.typography.bodyBoldSm)};
	margin-right: ${semantic.spacing.stackXxs};
`;

const optionStyles = ({
	selected,
	tint = semantic.colors.fill.selectedWeaker,
	border = semantic.colors.border.selected,
}: {
	selected: boolean;
	tint?: string;
	border?: string;
}) => css`
	${convertTypographyToEmotionStringStyle(semantic.typography.bodySm)};
	display: inline-flex;
	align-items: center;
	gap: ${semantic.spacing.stackXxs};
	padding: 4px 10px;
	border: 1px solid ${selected ? border : semantic.colors.border.weak};
	border-radius: 999px;
	background-color: ${selected ? tint : semantic.colors.bg.base};
	box-shadow: ${selected ? `inset 0 0 0 1px ${border}` : 'none'};
	color: ${semantic.colors.text.strong};
	cursor: pointer;

	&:hover {
		border-color: ${border};
	}

	&:disabled {
		cursor: default;
		opacity: 0.5;
		border-color: ${semantic.colors.border.weak};
	}
`;

const countStyles = css`
	font-variant-numeric: tabular-nums;
	color: ${semantic.colors.text.weak};
`;

/**
 * Buttons to show only the records with some of the changes, each with how many records
 * have it, in its change's colour. With none pressed, or "All changes", every record shows.
 */
export const ReportChangeFilter = ({
	selected,
	counts,
	onChange,
}: {
	selected: readonly ReportChange[];
	counts: Record<ReportChange, number>;
	onChange: (selected: ReportChange[]) => void;
}) => (
	<div role="group" aria-labelledby="report-change-filter" css={filterStyles}>
		<span id="report-change-filter" css={filterLabelStyles}>
			Show
		</span>
		<button
			type="button"
			css={optionStyles({ selected: selected.length === 0 })}
			aria-pressed={selected.length === 0}
			onClick={() => onChange([])}
		>
			All changes
		</button>
		{reportChanges.map((change) => {
			const { name, symbol, accent } = reportChangeDisplay[change];
			const isSelected = selected.includes(change);
			return (
				<button
					key={change}
					type="button"
					css={optionStyles({
						selected: isSelected,
						tint: accent.tint,
						border: accent.border,
					})}
					aria-pressed={isSelected}
					// One that no record has can't be picked, unless it already was.
					disabled={counts[change] === 0 && !isSelected}
					onClick={() =>
						onChange(
							isSelected
								? selected.filter((other) => other !== change)
								: // In the filter's order, whichever order they're picked in.
									reportChanges.filter(
										(other) => other === change || selected.includes(other),
									),
						)
					}
				>
					<Icon symbol={symbol} size="xs" fill={accent.text} />
					{name}
					<span css={countStyles}>{counts[change]}</span>
				</button>
			);
		})}
	</div>
);
