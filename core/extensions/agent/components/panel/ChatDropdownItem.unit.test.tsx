import lucideIcons from "@dynamicImports/lucide-icons";
import t from "@ext/localization/locale/translate";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { DropdownMenu, DropdownMenuContent } from "@ui-kit/Dropdown";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { SessionTabItem } from "../types/chat";
import { ChatDropdownItem } from "./ChatDropdownItem";

const session: SessionTabItem = { id: "s1", title: "Первый чат", hasUserMessage: true };

const pointerDown = (target: Element) => {
	const event = new MouseEvent("pointerdown", { bubbles: true, cancelable: true, button: 0 });
	Object.defineProperty(event, "pointerType", { value: "mouse" });
	fireEvent(target, event);
};

const clickActions = async () => {
	const button = screen.getByRole("button", { name: t("actions") });
	pointerDown(button);
	fireEvent.click(button);
	await act(async () => {
		await new Promise((resolve) => setTimeout(resolve, 0));
	});
};

const renderItem = (handlers: { onSelect?: jest.Mock; onClose?: jest.Mock; onEditingChange?: jest.Mock } = {}) =>
	render(
		<TooltipProvider>
			<DropdownMenu defaultOpen modal={false}>
				<DropdownMenuContent>
					<ChatDropdownItem
						editingSessionId={null}
						isActive={false}
						onClose={handlers.onClose ?? jest.fn()}
						onEditingChange={handlers.onEditingChange ?? jest.fn()}
						onRename={jest.fn()}
						onSelect={handlers.onSelect ?? jest.fn()}
						session={session}
					/>
				</DropdownMenuContent>
			</DropdownMenu>
		</TooltipProvider>,
	);

const renameItem = () => screen.queryByText(t("agent.tooltips.rename-session"));

describe("ChatDropdownItem actions", () => {
	beforeAll(async () => {
		await lucideIcons();
	});

	it("closes only the actions on a second click of the ellipsis, keeping the history open", async () => {
		const onSelect = jest.fn();
		renderItem({ onSelect });

		await clickActions();
		expect(renameItem()).not.toBeNull();

		await clickActions();
		expect(renameItem()).toBeNull();
		expect(screen.getByText(session.title)).not.toBeNull();
		expect(onSelect).not.toHaveBeenCalled();
	});

	it("starts renaming from the actions", async () => {
		const onEditingChange = jest.fn();
		renderItem({ onEditingChange });

		await clickActions();
		fireEvent.click(renameItem());

		expect(onEditingChange).toHaveBeenCalledWith(true);
		expect(renameItem()).toBeNull();
	});

	it("deletes the session from the actions", async () => {
		const onClose = jest.fn();
		const onSelect = jest.fn();
		renderItem({ onClose, onSelect });

		await clickActions();
		fireEvent.click(screen.getByText(t("agent.tooltips.delete-session")));

		expect(onClose).toHaveBeenCalledWith(session.id);
		expect(onSelect).not.toHaveBeenCalled();
	});
});
