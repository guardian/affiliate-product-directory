// Types only the client uses, and the tool's views. The shapes it shares with the server are in @common/tool-models.

import type { ArticlesPage, ArticleStatus, Section } from '@common/tool-models';

export type ArticlesState =
	| { status: 'loading' }
	| { status: 'loaded'; page: ArticlesPage }
	// The Panda cookie has expired since the page loaded.
	| { status: 'unauthenticated' }
	| { status: 'forbidden' }
	| { status: 'error' };

/** The tool's views, in the sidebar's order. The article list is the default. */
export const toolViews = [
	{ view: 'articles', name: 'Articles' },
	{ view: 'report', name: 'Report' },
	{ view: 'out-of-stock', name: 'Out of stock' },
] as const;

export type ToolView = (typeof toolViews)[number]['view'];

/** Which part of the article list is being viewed, as held in the page's URL. */
export interface ListParams {
	page: number;
	/** Undefined when articles from every section are shown. */
	section: Section | undefined;
	/** Just drafts or just live articles. Undefined when both are shown, drafts first. */
	status: ArticleStatus | undefined;
	/** Whether just the articles with live pricing are shown. */
	livePricing: boolean;
	/** An article's URL or path, to show just that article. Undefined to show the list. */
	path: string | undefined;
}
