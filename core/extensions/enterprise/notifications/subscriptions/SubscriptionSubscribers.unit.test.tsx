import { fireEvent, render, screen, within } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import SubscriptionSubscribers from "./SubscriptionSubscribers";
import type { Subscriber } from "./types";

const group: Subscriber = { kind: "group", value: "partial", name: "Operators", withoutAccess: 2 };
const user: Subscriber = { kind: "user", value: "maria@example.com", name: "Maria" };

describe("subscription group explanations", () => {
	test("clicking the second subscriber with the same name selects their email", async () => {
		Element.prototype.scrollIntoView = jest.fn();
		const second = { ...user, value: "another@example.com" };
		const onChange = jest.fn();
		render(
			<TooltipProvider>
				<SubscriptionSubscribers
					disabled={false}
					nodeKind="catalog"
					onChange={onChange}
					search={async () => [user, second].map((person) => ({ ...person, hasAccess: true }))}
					value={[]}
				/>
			</TooltipProvider>,
		);
		fireEvent.click(screen.getAllByRole("combobox")[1]);
		fireEvent.click(await screen.findByRole("option", { name: /Maria another@example.com/ }));
		expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ value: second.value })]);
	});

	test("the selected group shows the catalog access warning on hover and can still be removed", async () => {
		const onChange = jest.fn();
		render(
			<TooltipProvider>
				<SubscriptionSubscribers
					disabled={false}
					nodeKind="section"
					onChange={onChange}
					search={jest.fn(async () => [])}
					value={[group, user]}
				/>
			</TooltipProvider>,
		);
		expect(screen.queryByText(/Will not receive notifications because/)).toBeNull();
		expect(screen.queryByText(/Disabled notifications for themselves/)).toBeNull();
		const tag = screen.getByRole("group", { name: /Operators\. No access to the catalog/ });
		fireEvent.pointerMove(within(tag).getByRole("button", { name: "Operators" }), { pointerType: "mouse" });
		const tooltip = await screen.findByRole("tooltip");
		expect(tooltip.textContent).toBe("No access to the catalog");
		fireEvent.click(within(tag).getByLabelText("Удалить"));
		expect(onChange).toHaveBeenCalledWith([user]);
	});

	test("a disabled selector preserves the explanation and prevents removing the group", async () => {
		const onChange = jest.fn();
		render(
			<TooltipProvider>
				<SubscriptionSubscribers
					disabled
					nodeKind="article"
					onChange={onChange}
					search={jest.fn(async () => [])}
					value={[group]}
				/>
			</TooltipProvider>,
		);
		const tag = screen.getByRole("group", { name: /Operators\. No access to the catalog/ });
		expect(within(tag).queryByLabelText("Удалить")).toBeNull();
		fireEvent.pointerMove(within(tag).getByRole("button", { name: "Operators" }), { pointerType: "mouse" });
		expect((await screen.findByRole("tooltip")).textContent).toBe("No access to the catalog");
		expect(onChange).not.toHaveBeenCalled();
	});

	test("a group with catalog access shows no warning tag even if legacy excluded field is present", () => {
		const accessibleGroup = {
			kind: "group" as const,
			value: "editors",
			name: "Editors",
			withoutAccess: 0,
			excluded: 1,
		};
		render(
			<TooltipProvider>
				<SubscriptionSubscribers
					disabled={false}
					nodeKind="catalog"
					onChange={jest.fn()}
					search={jest.fn(async () => [])}
					value={[accessibleGroup as Subscriber]}
				/>
			</TooltipProvider>,
		);
		expect(screen.getByRole("group", { name: "Editors" })).toBeTruthy();
		expect(screen.queryByRole("button", { name: "Editors" })).toBeNull();
	});
});
