import { render, screen } from "@testing-library/react";
import { createElement } from "react";
import GroupItems from "./GroupItems";

jest.mock("../HomeGroupContext", () => ({
	useHomeGroup: () => ({ setIsAnyCardLoading: () => {}, linkByName: {}, editMode: true, inDndLayer: true }),
}));
jest.mock("./GroupStaticItems", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest's ESM interop flag has this fixed name.
	__esModule: true,
	default: ({ items }: { items: { id?: string }[] }) =>
		require("react").createElement("div", null, `static:${items.map((item) => item.id).join(",")}`),
}));
jest.mock("./GroupDraggableItems", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest's ESM interop flag has this fixed name.
	__esModule: true,
	default: () => require("react").createElement("div", { "data-testid": "draggable-items" }),
}));

const items = [{ type: "folder" as const, id: "nested", title: "Nested", items: [] }];

describe("GroupItems", () => {
	test("renders nested folders on a folder page without a drag container", async () => {
		const { rerender } = render(createElement(GroupItems, { catalogLinks: [], containerKey: "section", items }));
		// Waits for the lazy drag chunk, so the render below would show it at once if the guard let it through.
		await screen.findByTestId("draggable-items");

		rerender(createElement(GroupItems, { catalogLinks: [], items }));

		expect(screen.getByText("static:nested")).toBeTruthy();
		expect(screen.queryByTestId("draggable-items")).toBeNull();
	});
});
