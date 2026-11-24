import type { ConditionSource } from "@ext/conditions/logic/types";
import t from "@ext/localization/locale/translate";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Button } from "@ui-kit/Button";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { ConditionPopover } from "./ConditionPopover";

const SOURCES: ConditionSource[] = [
	{
		id: "city",
		title: "Город",
		options: [
			{ id: "msk", title: "Москва" },
			{ id: "kzn", title: "Казань" },
		],
	},
];

const pointerDown = (target: Element) => {
	const event = new MouseEvent("pointerdown", { bubbles: true, button: 0 });
	Object.defineProperty(event, "pointerType", { value: "mouse" });
	fireEvent(target, event);
};

const flushTimers = () =>
	act(async () => {
		await new Promise((resolve) => setTimeout(resolve, 0));
	});

const renderPopover = (value: string[] | null) => {
	const onChange = jest.fn();
	render(
		<TooltipProvider>
			<ConditionPopover
				action={{ icon: "eye", label: "Показать цель" }}
				onChange={onChange}
				sources={SOURCES}
				target="Цель"
				value={value}
			>
				<Button>open</Button>
			</ConditionPopover>
		</TooltipProvider>,
	);
	return onChange;
};

const trigger = () => screen.getByRole("button", { name: "open" });
const checkbox = (title: string) => screen.getByRole("checkbox", { name: title });
const open = () => fireEvent.click(trigger());

describe("ConditionPopover", () => {
	test("save writes the draft once and closes", () => {
		const onChange = renderPopover(["msk"]);
		open();

		fireEvent.click(checkbox("Казань"));
		expect(onChange).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole("button", { name: t("save") }));

		expect(onChange).toHaveBeenCalledTimes(1);
		expect(onChange).toHaveBeenCalledWith(["msk", "kzn"]);
		expect(screen.queryByRole("checkbox")).toBeNull();
	});

	test("cancel closes without writing and the next open starts from the saved value", () => {
		const onChange = renderPopover(["msk"]);
		open();
		fireEvent.click(checkbox("Казань"));

		fireEvent.click(screen.getByRole("button", { name: t("cancel") }));
		expect(screen.queryByRole("checkbox")).toBeNull();
		open();

		expect(onChange).not.toHaveBeenCalled();
		expect(checkbox("Казань").getAttribute("aria-checked")).toBe("false");
	});

	test("escape closes without writing", () => {
		const onChange = renderPopover(["msk"]);
		open();
		fireEvent.click(checkbox("Казань"));

		fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

		expect(screen.queryByRole("checkbox")).toBeNull();
		expect(onChange).not.toHaveBeenCalled();
	});

	test("a click outside closes without writing", async () => {
		const onChange = renderPopover(["msk"]);
		open();
		fireEvent.click(checkbox("Казань"));
		await flushTimers();

		pointerDown(document.body);

		expect(screen.queryByRole("checkbox")).toBeNull();
		expect(onChange).not.toHaveBeenCalled();
	});

	test("remove writes null and closes", () => {
		const onChange = renderPopover(["msk"]);
		open();

		fireEvent.click(screen.getByRole("button", { name: t("conditions.remove") }));

		expect(onChange).toHaveBeenCalledWith(null);
		expect(screen.queryByRole("checkbox")).toBeNull();
	});

	test("focus returns to the trigger after closing", async () => {
		renderPopover(["msk"]);
		open();

		fireEvent.click(screen.getByRole("button", { name: t("cancel") }));
		await flushTimers();

		expect(document.activeElement).toBe(trigger());
	});
});
