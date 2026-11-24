import WorkspaceService from "@core-ui/ContextServices/Workspace";
import {
	createContext,
	type MutableRefObject,
	useCallback,
	useContext,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	applyHomeScroll,
	cancelHomeReveal,
	enterHomeScrollWorkspace,
	type HomeScreen,
	leaveHomeScreen,
	retryHomeReveal,
	saveHomeScroll,
} from "./homeScrollMemory";

const SCROLL_KEYS = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "]);

type HomeScroll = { container: HTMLDivElement; activeKey: MutableRefObject<string | null> };

export const HomeScrollContext = createContext<HomeScroll | null>(null);

export const useHomeScrollOwner = () => {
	const [container, setContainer] = useState<HTMLDivElement | null>(null);
	const activeKey = useRef<string | null>(null);
	const workspacePath = WorkspaceService.current()?.path;

	// a home screen with no positions of its own (a workspace without catalogs) still leaves the previous workspace
	useLayoutEffect(() => enterHomeScrollWorkspace(workspacePath), [workspacePath]);

	// LegacyScrollShadowContainer re-attaches its ref on every render: a passed-through null would blink the context
	const ref = useCallback((element: HTMLDivElement | null) => {
		if (element) setContainer(element);
	}, []);

	useEffect(() => {
		if (!container) return;
		const save = () => {
			if (activeKey.current) saveHomeScroll(activeKey.current, container.scrollTop);
		};
		container.addEventListener("scroll", save, { passive: true });
		return () => container.removeEventListener("scroll", save);
	}, [container]);

	// the user scrolling by hand gives up a reveal still waiting for its target; a programmatic scroll does not
	useEffect(() => {
		if (!container) return;
		const onKeyDown = (event: KeyboardEvent) => {
			if (SCROLL_KEYS.has(event.key)) cancelHomeReveal();
		};
		// a press on the container itself, not on its content, is a grab of its scrollbar
		const onPointerDown = (event: PointerEvent) => {
			if (event.target === container) cancelHomeReveal();
		};
		container.addEventListener("wheel", cancelHomeReveal, { passive: true });
		container.addEventListener("touchmove", cancelHomeReveal, { passive: true });
		container.addEventListener("keydown", onKeyDown);
		container.addEventListener("pointerdown", onPointerDown);
		return () => {
			container.removeEventListener("wheel", cancelHomeReveal);
			container.removeEventListener("touchmove", cancelHomeReveal);
			container.removeEventListener("keydown", onKeyDown);
			container.removeEventListener("pointerdown", onPointerDown);
		};
	}, [container]);

	const scroll = useMemo(() => (container ? { container, activeKey } : null), [container]);

	return { ref, scroll };
};

/** `content` is the screen's data: when it changes, a reveal still waiting for its target looks for it again */
export const useHomeScrollPosition = (href: string, screen: HomeScreen, content?: unknown) => {
	const scroll = useContext(HomeScrollContext);
	const workspacePath = WorkspaceService.current()?.path;

	useLayoutEffect(() => {
		if (!scroll) return;
		scroll.activeKey.current = href;
		applyHomeScroll(scroll.container, workspacePath, href, screen);
		return () => leaveHomeScreen(href);
	}, [scroll, workspacePath, href, screen]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: `content` is the trigger, it is not read
	useLayoutEffect(() => {
		if (scroll) retryHomeReveal(scroll.container, href);
	}, [scroll, href, content]);
};
