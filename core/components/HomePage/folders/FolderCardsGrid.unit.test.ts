import { render, screen } from "@testing-library/react";
import { createElement } from "react";
import FolderCardsGrid from "./FolderCardsGrid";

jest.mock("../Card", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest's ESM interop flag has this fixed name.
	__esModule: true,
	default: ({ name }: { name: string }) => require("react").createElement("div", null, name),
}));
jest.mock("./FolderCardsDnd", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest's ESM interop flag has this fixed name.
	__esModule: true,
	default: () => require("react").createElement("div", { "data-testid": "folder-dnd" }),
}));

const props = {
	items: ["guide"],
	linkByName: { guide: { name: "guide" } as never },
	setIsAnyCardLoading: () => {},
	editMode: true,
	onReorder: () => {},
	onRemoveFromFolder: () => {},
};

describe("FolderCardsGrid", () => {
	test.each(["onReorder", "onRemoveFromFolder"])(
		"does not enable dnd without %s, which persists folder edits",
		async (missingCallback) => {
			const { rerender } = render(createElement(FolderCardsGrid, props));
			// Waits for the lazy dnd chunk, so the render below would show it at once if the guard let it through.
			await screen.findByTestId("folder-dnd");

			rerender(createElement(FolderCardsGrid, { ...props, [missingCallback]: undefined }));

			expect(screen.getByText("guide")).toBeTruthy();
			expect(screen.queryByTestId("folder-dnd")).toBeNull();
		},
	);
});
