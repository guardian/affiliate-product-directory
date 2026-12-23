import { css } from '@emotion/react';
import { baseColors, semanticColors, semanticSpacing } from '@guardian/stand';
import type { Stage } from './ProdData';

// The tool's colour, from Stand's orange scale. It marks the tool in its top bar and icon
// (in TopToolbar) and an open article: the bar down its left edge, its bottom border and
// the bar of actions on it.
export const accent = {
	strong: baseColors.orange[400],
	tint: baseColors.orange[900],
	tintBorder: baseColors.orange[800],
};

// The banner outside PROD uses Composer's colours for its stage banner, so DEV and CODE
// look the same in both tools: black on yellow for DEV, white on orange-red for CODE.
const stageBannerColours: Record<
	Exclude<Stage, 'PROD'>,
	{ background: string; text: string }
> = {
	DEV: { background: '#FFBB00', text: '#000000' },
	CODE: { background: '#A42C0E', text: '#FFFFFF' },
};

export const stageBannerTheme = (stage: Exclude<Stage, 'PROD'>) => {
	const { background, text } = stageBannerColours[stage];
	return {
		shared: { content: { color: text } },
		warning: { backgroundColor: background, icon: { color: text } },
	};
};

// Drafts are marked in Stand's yellow, as Composer marks content that isn't live: a tinted
// row with a stripe down its left edge, and a "Draft" badge by the headline.
export const draftAccent = {
	stripe: baseColors.yellow[400],
	tint: baseColors.yellow[900],
	tintHover: baseColors.yellow[800],
};

// Articles with live pricing are marked in Stand's green: a tinted row, and a "Live pricing"
// badge by the products' heading once it's opened.
export const livePricingAccent = {
	tint: baseColors.green[900],
	tintHover: baseColors.green[800],
};

// Stand's AlertBanner is one line high, with its text centred. Where its text wraps, in a
// narrow column or a dialog, the banner grows to fit it, with the text and icon from the
// top left.
export const wrappingBannerTheme = {
	shared: {
		height: 'auto',
		padding: { top: semanticSpacing.stackXs, bottom: semanticSpacing.stackXs },
		content: { justifyContent: 'flex-start', alignItems: 'flex-start' },
	},
};

/** Read by screen readers, but not shown. */
export const visuallyHidden = css`
	position: absolute;
	width: 1px;
	height: 1px;
	overflow: hidden;
	clip-path: inset(50%);
	white-space: nowrap;
`;

// A Current price far from the article's is marked in Stand's warning colours: a tinted
// cell in the product list, and a tag on the article's row.
export const priceGapAccent = {
	tint: baseColors.yellow[900],
	icon: semanticColors.border.warning,
	text: semanticColors.text.warning,
};

// A product whose price an editor has disabled, so that articles don't use it, is marked in
// Stand's red: a tinted row in the product list.
export const disabledAccent = {
	tint: baseColors.red[900],
	text: semanticColors.text.error,
};

// A starred article's star, in Stand's yellow.
export const starColour = baseColors.yellow[500];

// An article's section, as a Badge in front of its path, as the lists have no column for
// the section. Smaller than Stand's smallest badge, with even padding (its own is 1px above
// and 3px below), and on the path's baseline.
export const sectionBadgeStyles = (colour: string) => css`
	margin-right: ${semanticSpacing.stackXxs};
	padding: 2px 4px;
	font-size: 0.625rem;
	line-height: 1;
	letter-spacing: 0.02em;
	vertical-align: baseline;
	border-radius: 2px;
	background-color: ${colour};
	color: ${semanticColors.text.strongerInverse};
`;

// A price report's changes are marked in Stand's red where an editor may need to act, a
// price gone up or a product gone out of stock, and in its green for the good news, a price
// gone down or a product back in stock: a tinted cell for the current price or
// availability, and the filter's button for that change.
export const reportChangeAccents = {
	worse: {
		text: semanticColors.text.error,
		tint: baseColors.red[900],
		border: baseColors.red[700],
	},
	better: {
		text: semanticColors.text.success,
		tint: baseColors.green[900],
		border: baseColors.green[700],
	},
};
