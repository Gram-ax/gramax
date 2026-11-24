import type { DraggableAttributes } from "@dnd-kit/core";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { SideMenuItemContent, type SideMenuItemContentProps } from "./SideMenuItemContent";

const passThrough = ({ children }: { children: ReactNode }) => <>{children}</>;

jest.mock("@ui-kit/Tooltip", () => ({ TextOverflowTooltip: passThrough }));
jest.mock("@ext/navigation/catalog/SidebarNavigation/hooks/useNavigationItemClick", () => ({
	useNavigationItemClick: () => () => undefined,
}));
jest.mock("./NavigationIndicator", () => ({ NavigationIndicator: () => null }));
jest.mock("./NavigationItemCommentCounter", () => ({ NavigationItemCommentCounter: () => null }));
jest.mock("./NavigationItemLink", () => ({ NavigationItemLink: passThrough }));
jest.mock("./NavigationTreeItemActions", () => ({ NavigationTreeItemActions: () => null }));

type RowState = Pick<SideMenuItemContentProps, "isDropTarget" | "isInsertionTarget" | "isNested">;

const row = ({ isNested = false, ...state }: Partial<RowState>) => {
	render(
		<SideMenuItemContent
			data={{ title: "Archive", pathname: "/archive", ref: { path: "archive" } } as ItemLink}
			dragAttributes={{ role: "button" } as DraggableAttributes}
			isCategory
			isMultiSelected={false}
			isNested={isNested}
			isSelected
			level={isNested ? 2 : 1}
			onSelect={() => undefined}
			{...state}
		/>,
	);
	return screen.getByRole("button", { name: "Archive" });
};

const isLit = (button: HTMLElement) => button.classList.contains("bg-secondary-bg-hover");

describe("A navigation row", () => {
	test.each([{ isNested: false }, { isNested: true }])(
		"reports itself as the drop target on the button it lights up (nested: $isNested)",
		({ isNested }) => {
			const target = row({ isDropTarget: true, isNested });

			expect(target.getAttribute("data-drop-target")).toBe("true");
			expect(isLit(target)).toBe(true);
		},
	);

	test("lit by an insertion line is not a drop target", () => {
		const parent = row({ isInsertionTarget: true });

		expect(parent.hasAttribute("data-drop-target")).toBe(false);
		expect(isLit(parent)).toBe(true);
	});

	test("reports nothing while no drop lands in it", () => {
		const idle = row({});

		expect(idle.hasAttribute("data-drop-target")).toBe(false);
		expect(isLit(idle)).toBe(false);
	});
});
