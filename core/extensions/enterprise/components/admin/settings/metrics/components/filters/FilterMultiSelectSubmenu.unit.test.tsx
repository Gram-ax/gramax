import { render, screen, waitFor } from "@testing-library/react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@ui-kit/Dropdown";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { ComponentPropsWithoutRef, ReactNode } from "react";
import FilterMultiSelectSubmenu from "./FilterMultiSelectSubmenu";

interface ChildrenProps {
	children?: ReactNode;
}

interface SelectableProps extends ChildrenProps {
	checked?: boolean;
	onSelect?: (event: { preventDefault: () => void }) => void;
}

jest.mock("@ui-kit/ScrollShadowContainer", () => ({
	ScrollShadowContainer: ({ children, className, onScroll }: ComponentPropsWithoutRef<"div">) => (
		<div className={className} data-testid="scroll-shadow-container" onScroll={onScroll}>
			{children}
		</div>
	),
}));

jest.mock("@ui-kit/Dropdown", () => {
	const actual = jest.requireActual("@ui-kit/Dropdown");
	return {
		...actual,
		DropdownMenu: ({ children }: ChildrenProps) => <div>{children}</div>,
		DropdownMenuTrigger: ({ children }: ChildrenProps) => <div>{children}</div>,
		DropdownMenuContent: ({ children }: ChildrenProps) => <div>{children}</div>,
		DropdownMenuSub: ({ children, onOpenChange }: ChildrenProps & { onOpenChange?: (open: boolean) => void }) => {
			onOpenChange?.(true);
			return <div>{children}</div>;
		},
		DropdownMenuSubTrigger: ({ children }: ChildrenProps) => <button type="button">{children}</button>,
		DropdownMenuSubContent: ({ children }: ChildrenProps) => <div data-testid="submenu-content">{children}</div>,
		DropdownMenuSearchItem: (props: ComponentPropsWithoutRef<"input">) => <input {...props} />,
		DropdownMenuSeparator: () => <hr />,
		DropdownMenuItem: ({ children, onSelect }: SelectableProps) => (
			<button onClick={() => onSelect?.({ preventDefault: () => {} })} type="button">
				{children}
			</button>
		),
		DropdownMenuCheckboxItem: ({ children, checked, onSelect }: SelectableProps) => (
			<button
				aria-checked={checked}
				onClick={() => onSelect?.({ preventDefault: () => {} })}
				role="menuitemcheckbox"
				type="button"
			>
				{children}
			</button>
		),
	};
});

describe("FilterMultiSelectSubmenu", () => {
	test("wraps list in ScrollShadowContainer and places clear button in footer after list", async () => {
		const fetchItems = jest.fn().mockResolvedValue({ items: ["a@test.com", "b@test.com"], hasMore: false });
		const onClear = jest.fn();

		const { rerender } = render(
			<TooltipProvider>
				<DropdownMenu open>
					<DropdownMenuTrigger>Filters</DropdownMenuTrigger>
					<DropdownMenuContent>
						<FilterMultiSelectSubmenu
							clearText="Сбросить выбор"
							fetchItems={fetchItems}
							icon="users"
							label="Пользователи"
							noResultsText="Пусто"
							onClear={onClear}
							onToggle={jest.fn()}
							searchPlaceholder="Поиск"
							selected={[]}
						/>
					</DropdownMenuContent>
				</DropdownMenu>
			</TooltipProvider>,
		);

		await waitFor(() => expect(screen.getByTestId("scroll-shadow-container")).toBeTruthy());
		expect(screen.queryByText("Сбросить выбор")).toBeNull();

		rerender(
			<TooltipProvider>
				<DropdownMenu open>
					<DropdownMenuTrigger>Filters</DropdownMenuTrigger>
					<DropdownMenuContent>
						<FilterMultiSelectSubmenu
							clearText="Сбросить выбор"
							fetchItems={fetchItems}
							icon="users"
							label="Пользователи"
							noResultsText="Пусто"
							onClear={onClear}
							onToggle={jest.fn()}
							searchPlaceholder="Поиск"
							selected={["a@test.com"]}
						/>
					</DropdownMenuContent>
				</DropdownMenu>
			</TooltipProvider>,
		);

		const list = screen.getByTestId("scroll-shadow-container");
		const clearBtn = await screen.findByText("Сбросить выбор");
		expect(list.compareDocumentPosition(clearBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

		clearBtn.click();
		expect(onClear).toHaveBeenCalledTimes(1);
	});
});
