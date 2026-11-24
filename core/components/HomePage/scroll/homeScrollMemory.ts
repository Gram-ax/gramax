// module scope: the home page unmounts while a catalog is open, the positions have to outlive it
const positions = new Map<string, number>();
const folderHrefs = new Set<string>();
// `armed`: the screen the reveal is for has already been shown, so leaving that screen gives the reveal up
let pendingReveal: { href: string; selector: string; overSaved: boolean; armed: boolean } | null = null;
let shownHref: string | null = null;
let workspace: string | undefined;

export type HomeScreen = "home" | "folder";

export type HomeRevealOptions = {
	/** reveal the target even when the screen has a saved position — a screen the user is sent to, not returns to */
	overSaved?: boolean;
};

export const saveHomeScroll = (href: string, top: number) => {
	positions.set(href, top);
};

export const requestHomeReveal = (href: string, selector: string, { overSaved = false }: HomeRevealOptions = {}) => {
	pendingReveal = { href, selector, overSaved, armed: href === shownHref };
};

// a hand scroll moves the screen being shown: a reveal still waiting for another screen is not about it
export const cancelHomeReveal = () => {
	if (pendingReveal?.armed) pendingReveal = null;
};

export const enterHomeScrollWorkspace = (path: string | undefined) => {
	if (path === workspace) return;
	workspace = path;
	positions.clear();
	folderHrefs.clear();
	pendingReveal = null;
};

const forgetFolderScrolls = () => {
	for (const href of folderHrefs) positions.delete(href);
	folderHrefs.clear();
};

const centeredTop = (container: HTMLElement, target: Element) => {
	const containerRect = container.getBoundingClientRect();
	const targetRect = target.getBoundingClientRect();
	const { scrollTop } = container;

	const targetCenter = targetRect.top + targetRect.height / 2 - containerRect.top;
	return Math.max(0, scrollTop + targetCenter - containerRect.height / 2);
};

// a target not rendered yet keeps the reveal pending: `retryHomeReveal` looks again when the screen's data changes
const revealTop = (container: HTMLElement) => {
	const target = container.querySelector(pendingReveal.selector);
	if (!target) return null;
	pendingReveal = null;
	return centeredTop(container, target);
};

export const applyHomeScroll = (
	container: HTMLElement,
	workspacePath: string | undefined,
	href: string,
	screen: HomeScreen,
) => {
	enterHomeScrollWorkspace(workspacePath);
	// a folder reopened from home starts at the top, but going back to it from a catalog finds it where it was left
	if (screen === "home") forgetFolderScrolls();
	else folderHrefs.add(href);
	shownHref = href;

	if (pendingReveal?.href !== href) pendingReveal = null;
	const saved = positions.get(href);
	if (pendingReveal && saved !== undefined && !pendingReveal.overSaved) pendingReveal = null;
	if (pendingReveal) pendingReveal.armed = true;

	const top = (pendingReveal && revealTop(container)) ?? saved ?? 0;
	container.scrollTop = top;
	positions.set(href, top);
};

export const retryHomeReveal = (container: HTMLElement, href: string) => {
	if (pendingReveal?.href !== href) return;
	const top = revealTop(container);
	if (top === null) return;
	container.scrollTop = top;
	positions.set(href, top);
};

export const leaveHomeScreen = (href: string) => {
	if (shownHref === href) shownHref = null;
	if (pendingReveal?.href === href && pendingReveal.armed) pendingReveal = null;
};
