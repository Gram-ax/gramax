import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Table, TableBody } from "@ui-kit/Table";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { ComponentStatusRow } from "./ComponentStatusRow";

jest.mock("@ui-kit/Icon", () => ({ Icon: () => <svg aria-hidden="true" /> }));
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest uses this exact ES module interop marker.
	__esModule: true,
	default: (key: string, values?: { name: string }) => {
		if (key.endsWith(".name")) return "AI";
		if (key.endsWith(".hint")) return "AI service availability and outage impact.";
		if (key.endsWith(".description")) return `About: ${values.name}`;
		return key;
	},
}));

const renderRow = () =>
	render(
		<TooltipProvider>
			<Table>
				<TableBody>
					<ComponentStatusRow component={{ id: "ai", status: "unhealthy" }} />
				</TableBody>
			</Table>
		</TooltipProvider>,
	);

const tap = (target: HTMLElement) => {
	const down = new Event("pointerdown", { bubbles: true });
	Object.defineProperty(down, "pointerType", { value: "touch" });
	fireEvent(target, down);
	fireEvent.pointerUp(target);
	fireEvent.click(target);
};

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
	jest.clearAllTimers();
	jest.useRealTimers();
});

test("opens the informational icon on touch without mobile-hiding classes and closes on Escape", async () => {
	renderRow();
	const icon = screen.getByRole("img", { name: "About: AI" });
	tap(icon);
	const tooltip = await screen.findByRole("tooltip");
	expect(tooltip.textContent).toContain("AI service availability and outage impact.");
	expect(tooltip.parentElement.className).not.toMatch(/\bhidden\b/);
	expect(icon.tagName).toBe("SPAN");
	fireEvent.keyDown(icon, { key: "Escape" });
	await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
});

test("closes a touch tooltip when tapping outside", async () => {
	renderRow();
	tap(screen.getByRole("img", { name: "About: AI" }));
	await screen.findByRole("tooltip");
	// Radix installs its outside-pointer listener on the next timer tick.
	act(() => jest.advanceTimersByTime(0));
	fireEvent.pointerDown(document.body);
	await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
});

test("opens on keyboard focus and closes on Escape", async () => {
	renderRow();
	const icon = screen.getByRole("img", { name: "About: AI" });
	fireEvent.keyDown(document, { key: "Tab" });
	fireEvent.focus(icon);
	await screen.findByRole("tooltip");
	fireEvent.keyDown(icon, { key: "Escape" });
	await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
});
