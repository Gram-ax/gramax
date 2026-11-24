import { type ComponentType, lazy, useState, useSyncExternalStore } from "react";

const lazyWithPreload = <P extends object>(load: () => Promise<{ default: ComponentType<P> }>) => {
	const Lazy = lazy(load);
	let Loaded: ComponentType<P> | undefined;
	const preload = () =>
		load().then((module) => {
			Loaded = module.default;
		});
	const Component = (props: P) => {
		// fixed per mount: switching from `Lazy` to `Loaded` is a new component type and would remount the subtree
		const [Resolved] = useState(() => (Loaded ?? Lazy) as ComponentType<P>);
		return <Resolved {...props} />;
	};
	return Object.assign(Component, { preload });
};

// dnd-kit stays out of the read-only homepage bundle; once preloaded, entering edit mode never renders a Suspense fallback
export const SectionsDnd = lazyWithPreload(() => import("./SectionsDnd"));
export const GroupDraggableItems = lazyWithPreload(() => import("./GroupDraggableItems"));

let editorsLoaded = false;
const editorsLoadedListeners = new Set<() => void>();

export const preloadHomeEditors = async () => {
	await Promise.all([SectionsDnd.preload(), GroupDraggableItems.preload()]);
	editorsLoaded = true;
	for (const notify of editorsLoadedListeners) notify();
};

const subscribeEditorsLoaded = (notify: () => void) => {
	editorsLoadedListeners.add(notify);
	return () => editorsLoadedListeners.delete(notify);
};

export const useHomeEditorsLoaded = () =>
	useSyncExternalStore(
		subscribeEditorsLoaded,
		() => editorsLoaded,
		() => false,
	);
