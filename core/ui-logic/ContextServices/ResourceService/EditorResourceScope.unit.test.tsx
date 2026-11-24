import { render, screen } from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import { EditorResourceScope } from "./EditorResourceScope";
import ResourceService from "./ResourceService";
import { createResourceStore } from "./store/ResourceStore";
import { ResourceServiceContext, useResourceStoreContext } from "./store/ResourceStore.provider";

test("a modal uses the embedded editor's resources instead of the home page's service", () => {
	const store = createResourceStore({});
	store.getState().update("spec.yaml", Buffer.from("widget specification"));
	const service = { isEmbedded: true, getBuffer: (src: string) => store.getState().get(src) };
	const editor = {
		storage: { editorContext: { resourceService: service, resourceStore: store } },
	} as unknown as Editor;
	const Probe = () => {
		const resourceService = ResourceService.value;
		const resourceStore = useResourceStoreContext();
		expect(resourceStore).toBe(store);
		return <div>{resourceService.getBuffer("spec.yaml").toString()}</div>;
	};
	render(
		<EditorResourceScope editor={editor}>
			<Probe />
		</EditorResourceScope>,
	);
	expect(screen.getByText("widget specification")).toBeTruthy();
});

test("article modals keep their surrounding resource service", () => {
	const service = { getBuffer: () => Buffer.from("article specification") };
	const Probe = () => <div>{ResourceService.value.getBuffer("spec.yaml").toString()}</div>;
	render(
		<ResourceServiceContext.Provider value={service as never}>
			<EditorResourceScope>
				<Probe />
			</EditorResourceScope>
		</ResourceServiceContext.Provider>,
	);
	expect(screen.getByText("article specification")).toBeTruthy();
});
