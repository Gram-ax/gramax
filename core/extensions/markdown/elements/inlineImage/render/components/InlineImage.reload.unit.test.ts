import {
	renderInResourceStore,
	settle,
} from "@core-ui/ContextServices/ResourceService/__tests__/renderInResourceStore";
import { ResourceNotFoundError } from "@core-ui/ContextServices/ResourceService/errors";
import { loadInternalData } from "@core-ui/ContextServices/ResourceService/utils/utils";
import InlineImage from "@ext/markdown/elements/inlineImage/render/components/InlineImage";
import { act } from "@testing-library/react";
import { createElement } from "react";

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
jest.mock("@ext/markdown/elements/inlineImage/render/components/InlineImageError", () => {
	const react = require("react");
	return {
		// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
		__esModule: true,
		default: () => react.createElement("span", { "data-testid": "image-error" }),
	};
});

const SRC = "./icon.png";

describe("InlineImage after a failed load", () => {
	beforeEach(() => {
		jest.mocked(loadInternalData).mockReset();
		URL.createObjectURL = jest.fn(() => "blob:image");
		URL.revokeObjectURL = jest.fn();
	});

	it("shows the image again when a cleared cache loads the same file", async () => {
		jest.mocked(loadInternalData)
			.mockResolvedValueOnce({ buffer: Buffer.from("png-bytes") })
			.mockResolvedValueOnce({ error: new ResourceNotFoundError(SRC) })
			.mockResolvedValueOnce({ buffer: Buffer.from("png-bytes") });
		const { view, store } = renderInResourceStore(
			createElement(InlineImage, { src: SRC, alt: "", width: "16px", height: "16px" }),
		);
		await settle();

		act(() => store.getState().clear());
		await settle();
		expect(view.queryByTestId("image-error")).not.toBeNull();

		act(() => store.getState().clear());
		await settle();
		expect(view.queryByTestId("image-error")).toBeNull();
		expect(view.container.querySelector("img")?.getAttribute("src")).toBe("blob:image");
	});
});
