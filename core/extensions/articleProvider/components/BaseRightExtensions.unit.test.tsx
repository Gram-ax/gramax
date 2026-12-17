import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
} from "@ui-kit/Dropdown";
import type { ReactNode } from "react";
import BaseRightExtensions from "./BaseRightExtensions";

jest.mock("@core-ui/ApiServices/FetchService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { fetch: jest.fn() },
}));

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => ({
	useGetApiUrlCreator: () => jest.fn(),
	useApiUrlCreator: () => ({}),
}));

jest.mock("@ext/article/actions/EditMarkdownTrigger", () => () => null);
jest.mock("@ext/item/actions/DeleteItem", () => () => null);
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

const pointerClick = (target: HTMLElement) => {
	for (const type of ["pointerdown", "pointerup", "click"]) {
		const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ctrlKey: false });
		Object.defineProperty(event, "pointerType", { value: "mouse" });
		fireEvent(target, event);
	}
};

const renderNestedActions = (items?: ReactNode, activate = pointerClick) => {
	const onInsert = jest.fn();
	const onEdit = jest.fn();
	const onOpenChange = jest.fn();
	render(
		<DropdownMenu open>
			<DropdownMenuTrigger>Insert</DropdownMenuTrigger>
			<DropdownMenuContent>
				<DropdownMenuSub>
					<DropdownMenuSubTrigger>Fragments</DropdownMenuSubTrigger>
					<DropdownMenuSubContent>
						<DropdownMenuItem onSelect={onInsert} textValue="Test fragment">
							Test fragment
							<BaseRightExtensions
								id="test-fragment"
								items={() => items}
								onDelete={jest.fn()}
								onEdit={onEdit}
								onMarkdownChange={jest.fn()}
								onOpenChange={onOpenChange}
								providerType="fragment"
							/>
						</DropdownMenuItem>
					</DropdownMenuSubContent>
				</DropdownMenuSub>
			</DropdownMenuContent>
		</DropdownMenu>,
	);
	fireEvent.click(screen.getByRole("menuitem", { name: "Fragments" }));
	const fragment = screen.getByRole("menuitem", { name: /Test fragment/ });
	const trigger = screen.getByRole("button", { name: "actions", hidden: true });
	activate(trigger);
	return { fragment, onInsert, onEdit, onOpenChange };
};

describe("BaseRightExtensions nested menus", () => {
	test("opens once per full pointer click without inserting the enclosing fragment", async () => {
		const { onOpenChange, onInsert } = renderNestedActions();
		await screen.findByRole("menuitem", { name: "edit2" });
		expect(onOpenChange.mock.calls).toEqual([[true]]);
		expect(onInsert).not.toHaveBeenCalled();
	});

	test.each(["Enter", " ", "ArrowDown"])("opens with %p without inserting the enclosing fragment", async (key) => {
		const { onEdit, onInsert, onOpenChange } = renderNestedActions(undefined, (trigger) => {
			trigger.focus();
			expect(fireEvent.keyDown(trigger, { key })).toBe(false);
			fireEvent.keyUp(trigger, { key });
		});
		const action = await screen.findByRole("menuitem", { name: "edit2" });
		expect(onOpenChange.mock.calls).toEqual([[true]]);
		fireEvent.keyDown(action, { key: "Enter" });
		expect(onEdit).toHaveBeenCalledTimes(1);
		expect(onInsert).not.toHaveBeenCalled();
	});

	test("keeps the usage submenu open while the pointer enters a portaled result", async () => {
		const { fragment, onInsert } = renderNestedActions(
			<DropdownMenuSub>
				<DropdownMenuSubTrigger>Usages</DropdownMenuSubTrigger>
				<DropdownMenuSubContent>
					<DropdownMenuItem>Using article</DropdownMenuItem>
				</DropdownMenuSubContent>
			</DropdownMenuSub>,
		);
		const usages = await screen.findByRole("menuitem", { name: "Usages" });
		pointerClick(usages);
		const result = await screen.findByRole("menuitem", { name: "Using article" });
		await act(async () => usages.focus());

		const move = new MouseEvent("pointermove", { bubbles: true, clientX: 500, clientY: 300 });
		Object.defineProperty(move, "pointerType", { value: "mouse" });
		fireEvent(result, move);

		expect(result.isConnected).toBe(true);
		expect(document.activeElement).toBe(result);
		expect(document.activeElement).not.toBe(fragment);
		expect(onInsert).not.toHaveBeenCalled();
	});

	test("selects an action once without inserting the enclosing fragment", async () => {
		const { onEdit, onInsert } = renderNestedActions();
		pointerClick(await screen.findByRole("menuitem", { name: "edit2" }));

		expect(onEdit).toHaveBeenCalledTimes(1);
		expect(onInsert).not.toHaveBeenCalled();
		await waitFor(() => expect(screen.queryByRole("menuitem", { name: "edit2" })).toBeNull());
	});

	test("preserves a portaled usage link's selection and default action", async () => {
		const onNavigate = jest.fn();
		const { onInsert } = renderNestedActions(
			<DropdownMenuSub>
				<DropdownMenuSubTrigger>Usages</DropdownMenuSubTrigger>
				<DropdownMenuSubContent>
					<DropdownMenuItem asChild onSelect={onNavigate}>
						<a href="#using-article">Using article</a>
					</DropdownMenuItem>
				</DropdownMenuSubContent>
			</DropdownMenuSub>,
		);
		pointerClick(await screen.findByRole("menuitem", { name: "Usages" }));
		const link = await screen.findByRole("menuitem", { name: "Using article" });
		const click = new MouseEvent("click", { bubbles: true, cancelable: true });
		fireEvent(link, click);

		expect(onNavigate).toHaveBeenCalledTimes(1);
		expect(click.defaultPrevented).toBe(false);
		expect(link.getAttribute("href")).toBe("#using-article");
		expect(onInsert).not.toHaveBeenCalled();
	});
});
