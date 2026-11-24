import { CatalogStoreProvider } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { fireEvent, render, screen } from "@testing-library/react";
import { EditorContext } from "@tiptap/react";
import { ToggleGroup } from "@ui-kit/ToggleGroup";
import { TooltipProvider } from "@ui-kit/Tooltip";
import TabCase from "./TabCase";

jest.mock("@ext/properties/components/Helpers/NodeProperty", () => ({
	NodeProperty: () => <div>Catalog properties</div>,
}));

test.each([true, false])(
	"tab menu properties respect embedded=%s even with a surrounding catalog",
	async (isEmbedded) => {
		const editor = { storage: { editorContext: { resourceService: { isEmbedded } } } };
		render(
			<TooltipProvider>
				<CatalogStoreProvider data={{ name: "catalog" } as never}>
					<EditorContext.Provider value={{ editor } as never}>
						<ToggleGroup type="single" value="0">
							<TabCase idx={0} isActive isEdit name="Tab A" />
						</ToggleGroup>
					</EditorContext.Provider>
				</CatalogStoreProvider>
			</TooltipProvider>,
		);
		fireEvent.keyDown(screen.getByRole("radio", { name: "Tab A" }).closest('[aria-haspopup="menu"]'), {
			key: "Enter",
			code: "Enter",
		});
		await screen.findByRole("menu");
		expect(Boolean(screen.queryByText("Catalog properties"))).toBe(!isEmbedded);
		expect(screen.getByRole("menuitem", { name: "Rename" })).toBeTruthy();
	},
);
