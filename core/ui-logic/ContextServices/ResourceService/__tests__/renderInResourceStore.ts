import {
	ResourceStoreProvider,
	useResourceStoreContext,
} from "@core-ui/ContextServices/ResourceService/store/ResourceStore.provider";
import { act, render } from "@testing-library/react";
import { createElement, Fragment, type ReactElement } from "react";

/** Renders `element` in a resource store of its own and hands out that store. */
export const renderInResourceStore = (element: ReactElement) => {
	let store: ReturnType<typeof useResourceStoreContext>;
	const Capture = (): ReactElement => {
		store = useResourceStoreContext();
		return null;
	};
	const view = render(
		createElement(ResourceStoreProvider, null, createElement(Fragment, null, createElement(Capture), element)),
	);
	return { view, store };
};

/** Lets the loads a store change started answer and the components render what they brought. */
export const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
