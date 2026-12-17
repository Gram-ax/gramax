import {
	renderInResourceStore,
	settle,
} from "@core-ui/ContextServices/ResourceService/__tests__/renderInResourceStore";
import { ResourceNotFoundError } from "@core-ui/ContextServices/ResourceService/errors";
import { loadInternalData } from "@core-ui/ContextServices/ResourceService/utils/utils";
import Drawio from "@ext/markdown/elements/drawio/render/component/Drawio";
import { act } from "@testing-library/react";
import { createElement } from "react";

const passthrough = () => {
	const react = require("react");
	return ({ children }: { children?: unknown }) => react.createElement("div", null, children);
};

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = {};
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});
jest.mock("@core-ui/ContextServices/ResourceService/utils/utils", () => ({
	checkLfsPointer: () => undefined,
	loadInternalData: jest.fn(),
	loadExternalData: jest.fn(),
	getNoParentResource: jest.fn(),
}));
jest.mock("@components/Atoms/Image/Image", () => {
	const react = require("react");
	return {
		// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
		__esModule: true,
		default: ({ src }: { src: string }) => react.createElement("img", { "data-testid": "img", src }),
	};
});
jest.mock("@ext/markdown/elements/diagrams/component/DiagramError", () => {
	const react = require("react");
	return {
		// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
		__esModule: true,
		default: () => react.createElement("div", { "data-testid": "diagram-error" }),
	};
});
jest.mock("@ext/article/Components/ArticleComponentResizer", () => ({
	ArticleComponentResizer: passthrough(),
}));
jest.mock("@ext/markdown/elements/comment/edit/components/View/BlockCommentView", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: passthrough(),
}));
jest.mock("@core-ui/hooks/useElementInViewport", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => true,
}));

const SRC = "./scheme.drawio.svg";

describe("Drawio after a failed load", () => {
	beforeEach(() => {
		jest.mocked(loadInternalData).mockReset();
		URL.createObjectURL = jest.fn(() => "blob:diagram");
		URL.revokeObjectURL = jest.fn();
	});

	it("shows the diagram again when a cleared cache loads the same file", async () => {
		jest.mocked(loadInternalData)
			.mockResolvedValueOnce({ buffer: Buffer.from("<svg/>") })
			.mockResolvedValueOnce({ error: new ResourceNotFoundError(SRC) })
			.mockResolvedValueOnce({ buffer: Buffer.from("<svg/>") });
		const { view, store } = renderInResourceStore(
			createElement(Drawio, { id: "d", src: SRC, title: "", width: "100px", height: "50px" }),
		);
		await settle();

		act(() => store.getState().clear());
		await settle();
		expect(view.queryByTestId("diagram-error")).not.toBeNull();

		act(() => store.getState().clear());
		await settle();
		expect(view.queryByTestId("diagram-error")).toBeNull();
		expect(view.getByRole("img").shadowRoot?.querySelector("svg")).not.toBeNull();
	});
});
