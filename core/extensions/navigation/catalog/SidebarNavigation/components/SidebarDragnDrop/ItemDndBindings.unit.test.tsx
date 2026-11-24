import type { SideMenuItemContentProps } from "@ext/navigation/catalog/SidebarNavigation/components/Helpers/SideMenuItemContent";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import { render } from "@testing-library/react";
import { DraggableSideMenuItemContent } from "./ItemDndBindings";

jest.mock("@ext/navigation/catalog/SidebarNavigation/components/Helpers/SideMenuItemContent", () => ({
	SideMenuItemContent: ({ dragAttributes }: SideMenuItemContentProps) => <div {...dragAttributes} />,
}));

const row = (state: { disabled: boolean; undraggable?: boolean }) =>
	render(
		<DraggableSideMenuItemContent
			data={{ ref: { path: "fragments" } } as ItemLink}
			id="fragments"
			isCategory
			isMultiSelected={false}
			isNested={false}
			isSelected={false}
			level={1}
			onAddChild={() => undefined}
			onSelect={() => undefined}
			{...state}
		/>,
	).container.firstElementChild;

describe("A navigation row", () => {
	test("waits as disabled while the tree saves a drop, a read-only group's row too", () => {
		expect(row({ disabled: true }).getAttribute("aria-disabled")).toBe("true");
		expect(row({ disabled: true, undraggable: true }).getAttribute("aria-disabled")).toBe("true");
	});

	test("of a read-only group is not marked disabled, which would disable the actions inside it too", () => {
		const group = row({ disabled: false, undraggable: true });

		expect(group.getAttribute("aria-disabled")).toBeNull();
		expect(group.getAttribute("aria-roledescription")).toBeNull();
	});

	test("is draggable otherwise", () => {
		expect(row({ disabled: false }).getAttribute("aria-roledescription")).toBe("draggable");
	});
});
