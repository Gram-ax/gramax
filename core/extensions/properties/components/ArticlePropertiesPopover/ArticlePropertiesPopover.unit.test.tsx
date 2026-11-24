import { PropertyTypes } from "@ext/properties/models";
import PropertyColor from "@ext/properties/models/PropertyColor";
import { fireEvent, render, screen } from "@testing-library/react";
import { ArticlePropertiesPopover } from "./ArticlePropertiesPopover";

jest.mock("./ArticlePropertiesPopoverContent", () => ({
	ArticlePropertiesPopoverContent: () => <div>article-properties-popover-content</div>,
}));

describe("ArticlePropertiesPopover", () => {
	it("opens the article properties popover from the supplied plus trigger", () => {
		render(
			<ArticlePropertiesPopover
				catalogProperties={
					new Map([
						["owner", { id: "owner", name: "Owner", style: PropertyColor.blue, type: PropertyTypes.many }],
					])
				}
				isReadOnly={false}
				onDelete={jest.fn()}
				onSubmit={jest.fn()}
				properties={[]}
				trigger={<button type="button">Add property</button>}
			/>,
		);

		expect(screen.queryByText("article-properties-popover-content")).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "Add property" }));
		expect(screen.getByText("article-properties-popover-content")).toBeTruthy();
		expect(screen.getByTestId("article-properties-popover").className).toContain("sm:max-h-[65dvh]");
	});

	it("does not render the trigger for a read-only article", () => {
		render(
			<ArticlePropertiesPopover
				catalogProperties={new Map()}
				isReadOnly
				onDelete={jest.fn()}
				onSubmit={jest.fn()}
				properties={[]}
				trigger={<button type="button">Add property</button>}
			/>,
		);

		expect(screen.queryByRole("button", { name: "Add property" })).toBeNull();
	});
});
