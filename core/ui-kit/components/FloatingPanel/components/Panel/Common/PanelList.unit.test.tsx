import { fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { ReactElement } from "react";
import { PanelListItem } from "./PanelList";

const renderInApp = (ui: ReactElement) => render(<TooltipProvider>{ui}</TooltipProvider>);

describe("PanelListItem", () => {
	test("is a button named by its title and described by its description", () => {
		const onOpen = jest.fn();
		renderInApp(<PanelListItem description="Текст шаблона" onOpen={onOpen} title="Инструкция" />);

		const open = screen.getByRole("button", { name: "Инструкция", description: "Текст шаблона" });
		expect(open.getAttribute("type")).toBe("button");
		fireEvent.click(open);
		expect(onOpen).toHaveBeenCalledTimes(1);
	});

	test("keeps its actions outside the button that opens it", () => {
		const onOpen = jest.fn();
		const onAction = jest.fn();
		renderInApp(
			<PanelListItem
				actions={
					<button onClick={onAction} type="button">
						Действия
					</button>
				}
				onOpen={onOpen}
				title="Инструкция"
			/>,
		);

		fireEvent.click(screen.getByRole("button", { name: "Действия" }));
		expect(onAction).toHaveBeenCalledTimes(1);
		expect(onOpen).not.toHaveBeenCalled();
		expect(screen.getByRole("button", { name: "Инструкция" }).hasAttribute("aria-describedby")).toBe(false);
	});

	test("hands the attributes of a div to its root, not to the button that opens it", () => {
		renderInApp(
			<PanelListItem
				className="custom"
				data-testid="row"
				onOpen={jest.fn()}
				openTestId="row-open"
				role="listitem"
				style={{ color: "red" }}
				title="Инструкция"
			/>,
		);

		const row = screen.getByTestId("row");
		expect(row.getAttribute("role")).toBe("listitem");
		expect(row.classList.contains("custom")).toBe(true);
		expect(row.style.color).toBe("red");
		expect(row.contains(screen.getByTestId("row-open"))).toBe(true);
	});
});
