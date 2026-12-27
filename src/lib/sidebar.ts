/** Remembers the sidebar's state; a cookie, so the server draws it right at once. */
export const SIDEBAR_COOKIE = 'sidebar';

/** How wide it can be dragged when open, in pixels. */
const MIN = 180;
const MAX = 360;
const DEFAULT = 224;
/** Dragged narrower than this, it collapses to icons. */
const SNAP = 120;

export interface Sidebar {
	collapsed: boolean;
	/** When open; kept while collapsed, to open to the same width again. */
	width: number;
}

const clamp = (width: number) => Math.round(Math.min(MAX, Math.max(MIN, width)));

/** From the cookie: `open` or `collapsed`, with the width after a dash once it was set. */
export function parseSidebar(cookie: string | undefined): Sidebar {
	const [state, width] = (cookie ?? '').split('-');
	return { collapsed: state === 'collapsed', width: clamp(Number(width) || DEFAULT) };
}

export const formatSidebar = ({ collapsed, width }: Sidebar) =>
	`${collapsed ? 'collapsed' : 'open'}-${width}`;

/** Its state with the edge dragged to `edge`, when it was `width` wide before. */
export const dragSidebar = (edge: number, width: number): Sidebar =>
	edge < SNAP ? { collapsed: true, width } : { collapsed: false, width: clamp(edge) };
