import { css } from '@emotion/react';
import {
	semanticColors,
	semanticSpacing,
	semanticTypography,
} from '@guardian/stand';
import { Button } from '@guardian/stand/Button';
import { InlineMessage } from '@guardian/stand/InlineMessage';
import { convertTypographyToEmotionStringStyle } from '@guardian/stand/utils';
import type { ComponentProps, ReactNode } from 'react';

const pageStyles = css`
	padding: ${semanticSpacing.stackLg} ${semanticSpacing.stackMd};
`;

const titleStyles = css`
	${convertTypographyToEmotionStringStyle(semanticTypography.headingCompactMd)};
	margin: 0;
`;

/** The line under a page's title saying what it shows. */
export const pageDescriptionStyles = css`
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

/** A page of the tool other than the article list, such as the reports: its title over its content. */
export const ToolPage = ({
	id,
	title,
	children,
}: {
	/** For the title, which names the page for screen readers. */
	id: string;
	title: string;
	children: ReactNode;
}) => (
	<section css={pageStyles} aria-labelledby={id}>
		<h1 id={id} css={titleStyles}>
			{title}
		</h1>
		{children}
	</section>
);

/**
 * A message in place of a page's content, such as while it loads or when it can't be,
 * with a button to try again if given onRetry.
 */
export const PageMessage = ({
	level,
	children,
	onRetry,
}: {
	level: ComponentProps<typeof InlineMessage>['level'];
	children: ReactNode;
	onRetry?: () => void;
}) => (
	<div css={messageStyles}>
		<InlineMessage level={level}>{children}</InlineMessage>
		{onRetry && (
			<Button size="sm" onPress={onRetry}>
				Try again
			</Button>
		)}
	</div>
);
