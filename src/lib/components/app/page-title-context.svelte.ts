import { getContext, setContext } from 'svelte';

export type PageTitleContent = {
	title: string;
	closeLabel: string;
	closeHref?: string;
	onclose?: () => void;
};

const pageTitleStateKey = Symbol('page-title-state');

/** Holds the title and close button that a page shows instead of the name of its tracker. */
export class PageTitleState {
	private entry = $state.raw<{ id: symbol; content: PageTitleContent }>();

	get current() {
		return this.entry?.content;
	}

	show(id: symbol, content: PageTitleContent) {
		this.entry = { id, content };
	}

	hide(id: symbol) {
		if (this.entry?.id === id) this.entry = undefined;
	}
}

export function providePageTitleState() {
	const state = new PageTitleState();
	setContext(pageTitleStateKey, state);
	return state;
}

export function usePageTitleState() {
	const state = getContext<PageTitleState | undefined>(pageTitleStateKey);
	if (!state) throw new Error('PageTitle requires the app shell.');
	return state;
}
