import { act, fireEvent, render, screen } from "@testing-library/react";
import { DisabledReason, TooltipProvider } from "@ui-kit/Tooltip";
import { type ButtonHTMLAttributes, forwardRef, type ReactElement } from "react";

const button = () => screen.getByRole("button", { name: "Опубликовать" });

const renderInApp = (ui: ReactElement) => render(<TooltipProvider>{ui}</TooltipProvider>);

describe("DisabledReason", () => {
	test("a blocked action stays in the tab order and announces itself as disabled", () => {
		renderInApp(
			<DisabledReason reason="Выберите изменения">
				<button disabled type="button">
					Опубликовать
				</button>
			</DisabledReason>,
		);

		expect(button().hasAttribute("disabled")).toBe(false);
		expect(button().getAttribute("aria-disabled")).toBe("true");

		button().focus();
		expect(document.activeElement).toBe(button());
	});

	test("activation does nothing, by pointer and by keyboard alike", () => {
		const onClick = jest.fn();
		renderInApp(
			<DisabledReason reason="Выберите изменения">
				<button onClick={onClick} type="button">
					Опубликовать
				</button>
			</DisabledReason>,
		);

		fireEvent.click(button());
		fireEvent.keyDown(button(), { key: "Enter" });
		fireEvent.keyDown(button(), { key: " " });

		expect(onClick).not.toHaveBeenCalled();
	});

	test("the reason opens on keyboard focus", async () => {
		fireEvent.keyDown(document.body, { key: "Tab" });
		renderInApp(
			<DisabledReason reason="Выберите изменения">
				<button type="button">Опубликовать</button>
			</DisabledReason>,
		);

		button().focus();

		// Radix renders the open tooltip twice: the visible bubble and a copy for screen readers.
		expect(await screen.findAllByText("Выберите изменения")).not.toHaveLength(0);
	});

	test("the reason stays closed when a closing menu or dialog hands focus back after a mouse pick", async () => {
		renderInApp(
			<DisabledReason reason="Выберите изменения">
				<button type="button">Опубликовать</button>
			</DisabledReason>,
		);

		fireEvent.pointerDown(document.body);
		await act(async () => button().focus());

		expect(document.activeElement).toBe(button());
		expect(screen.queryAllByText("Выберите изменения")).toHaveLength(0);
	});

	test("the child keeps its own layout classes, and the disabled look merges into them", () => {
		// A child that merges the className it receives, as the primitive requires.
		const Row = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement>>(
			({ className, ...rest }, ref) => (
				<button
					className={["py-1 opacity-100", className].filter(Boolean).join(" ")}
					ref={ref}
					type="button"
					{...rest}
				>
					Опубликовать
				</button>
			),
		);

		renderInApp(
			<DisabledReason reason="Выберите изменения">
				<Row />
			</DisabledReason>,
		);

		const classes = button().className.split(" ");
		expect(classes).toContain("py-1");
		expect(classes).toContain("aria-disabled:opacity-50");
		expect(classes).toContain("aria-disabled:cursor-not-allowed");
	});

	test("a conflicting utility the child brings loses to the disabled look instead of piling up", () => {
		renderInApp(
			<DisabledReason reason="Выберите изменения">
				<button className="aria-disabled:opacity-25" type="button">
					Опубликовать
				</button>
			</DisabledReason>,
		);

		const classes = button().className.split(" ");
		expect(classes).toContain("aria-disabled:opacity-50");
		expect(classes).not.toContain("aria-disabled:opacity-25");
	});

	test("an available action is rendered untouched", () => {
		const onClick = jest.fn();
		renderInApp(
			<DisabledReason disabled={false} reason="Выберите изменения">
				<button onClick={onClick} type="button">
					Опубликовать
				</button>
			</DisabledReason>,
		);

		fireEvent.click(button());

		expect(button().hasAttribute("aria-disabled")).toBe(false);
		expect(onClick).toHaveBeenCalledTimes(1);
	});
});
