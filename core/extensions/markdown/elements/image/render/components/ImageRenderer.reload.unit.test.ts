import {
	renderInResourceStore,
	settle,
} from "@core-ui/ContextServices/ResourceService/__tests__/renderInResourceStore";
import { ResourceNotFoundError } from "@core-ui/ContextServices/ResourceService/errors";
import { loadInternalData } from "@core-ui/ContextServices/ResourceService/utils/utils";
import ImageRenderer from "@ext/markdown/elements/image/render/components/ImageRenderer";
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
jest.mock("@ext/markdown/elements/image/render/components/ImageError", () => {
	const react = require("react");
	return {
		// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
		__esModule: true,
		default: () => react.createElement("div", { "data-testid": "image-error" }),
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
jest.mock("@ext/markdown/elements/image/render/components/ObjectRenderer", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => null,
}));
jest.mock("@core-ui/ContextServices/ArticleRef", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { value: { current: null } },
}));
jest.mock("@core-ui/hooks/useElementInViewport", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => true,
}));
jest.mock("@ext/markdown/elements/image/render/hooks/useImageDecoded", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => false,
}));
jest.mock("@ext/markdown/elements/image/render/logic/cropImage", () => ({
	cropImage: () => Promise.resolve(new Blob(["image"])),
}));

const SRC = "./oshibki-agenta.webp";

const renderImage = () => renderInResourceStore(createElement(ImageRenderer, { realSrc: SRC }));

const image = { buffer: Buffer.from("webp-bytes") };
const notServed = { error: new ResourceNotFoundError(SRC) };

describe("ImageRenderer after a failed load", () => {
	beforeEach(() => {
		jest.mocked(loadInternalData).mockReset();
		URL.createObjectURL = jest.fn(() => "blob:image");
		URL.revokeObjectURL = jest.fn();
	});

	it("shows the image again when a cleared cache loads the same file", async () => {
		jest.mocked(loadInternalData)
			.mockResolvedValueOnce(image)
			.mockResolvedValueOnce(notServed)
			.mockResolvedValueOnce(image);
		const { view, store } = renderImage();
		await settle();
		expect(view.getByTestId("img").getAttribute("src")).toBe("blob:image");

		act(() => store.getState().clear());
		await settle();
		expect(view.queryByTestId("image-error")).not.toBeNull();

		act(() => store.getState().clear());
		await settle();
		expect(view.queryByTestId("image-error")).toBeNull();
		expect(view.getByTestId("img").getAttribute("src")).toBe("blob:image");
	});

	it("keeps the error of a file that is not served while a cleared cache asks for it again", async () => {
		jest.mocked(loadInternalData)
			.mockResolvedValueOnce(notServed)
			.mockImplementationOnce(() => new Promise(() => {}));
		const { view, store } = renderImage();
		await settle();
		expect(view.queryByTestId("image-error")).not.toBeNull();

		act(() => store.getState().clear());
		await settle();
		expect(view.queryByTestId("image-error")).not.toBeNull();
	});

	it("shows the image a later delivery brings", async () => {
		jest.mocked(loadInternalData).mockResolvedValueOnce(notServed);
		const { view, store } = renderImage();
		await settle();
		expect(view.queryByTestId("image-error")).not.toBeNull();

		act(() => store.getState().update(SRC, image.buffer));
		await settle();
		expect(view.queryByTestId("image-error")).toBeNull();
		expect(view.getByTestId("img").getAttribute("src")).toBe("blob:image");
	});
});
