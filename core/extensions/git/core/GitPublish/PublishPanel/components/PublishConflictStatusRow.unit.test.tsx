import { fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { PublishConflictStatusRow } from "./PublishConflictStatusRow";

const renderRow = ({ isResolving = false, onResolveAll = jest.fn() } = {}) =>
	render(
		<TooltipProvider>
			<PublishConflictStatusRow isResolving={isResolving} onResolveAll={onResolveAll} total={3} />
		</TooltipProvider>,
	);

const actions = () => screen.getByRole("button", { name: "Resolve catalog conflicts" });

test("counts the catalog conflicts without offering to step through them", () => {
	renderRow();

	expect(screen.getByText("3")).not.toBeNull();
	expect(screen.queryByRole("button", { name: "Previous change" })).toBeNull();
	expect(screen.queryByRole("button", { name: "Next change" })).toBeNull();
});

test.each([
	["Keep my version in all conflicts", "mine"],
	["Take repository version in all conflicts", "incoming"],
])("resolves every conflict from the menu: %s", async (item, resolution) => {
	const onResolveAll = jest.fn();
	renderRow({ onResolveAll });

	fireEvent.keyDown(actions(), { key: "Enter" });
	fireEvent.click(await screen.findByRole("menuitem", { name: item }));

	expect(onResolveAll).toHaveBeenCalledTimes(1);
	expect(onResolveAll).toHaveBeenCalledWith(resolution);
});

test("locks the bulk actions while conflicts are being resolved", () => {
	renderRow({ isResolving: true });

	expect(actions()).toHaveProperty("disabled", true);
});
