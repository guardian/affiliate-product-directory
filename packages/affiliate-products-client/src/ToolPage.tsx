import { css } from '@emotion/react';
import { semantic } from '@guardian/stand';
import { Button } from '@guardian/stand/Button';
import { InlineMessage } from '@guardian/stand/InlineMessage';
import { convertTypographyToEmotionStringStyle } from '@guardian/stand/utils';
import type { ComponentProps, ReactNode } from 'react';

const pageStyles = css`
	padding: ${semantic.spacing.stackLg} ${semantic.spacing.stackMd};
`;

const titleStyles = css`
	${convertTypographyToEmotionStringStyle(semantic.typography.headingMd)};
	margin: 0;
`;

/** The line under a page's title saying what it shows. */
export const pageDescriptionStyles = css`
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
