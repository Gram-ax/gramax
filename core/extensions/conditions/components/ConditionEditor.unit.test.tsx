import type { ConditionSource } from "@ext/conditions/logic/types";
import t from "@ext/localization/locale/translate";
import { fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { ConditionEditor } from "./ConditionEditor";

const SOURCES: ConditionSource[] = [
	{
		id: "city",
		title: "Город",
		ordinal: 1,
		options: [
			{ id: "msk", title: "Москва" },
			{ id: "kzn", title: "Казань" },
		],
	},
	{ id: "office", title: "Офис", ordinal: 2, options: [{ id: "o1", title: "Первый" }] },
];

const renderEditor = (value: string[] | null) => {
	const handlers = { onSave: jest.fn(), onRemove: jest.fn(), onCancel: jest.fn() };
	render(
		<TooltipProvider>
			<ConditionEditor
				action={{ icon: "eye", label: "Показать цель" }}
				sources={SOURCES}
				target="Вопрос 3 · Цель"
				value={value}
				{...handlers}
			/>
		</TooltipProvider>,
	);
	return handlers;
};

const checkbox = (title: string) => screen.getByRole("checkbox", { name: title });
const button = (name: string) => screen.getByRole("button", { name });
const chooseSource = (title: string) => {
	fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" });
	fireEvent.click(screen.getByRole("option", { name: title }));
};

describe("ConditionEditor", () => {
	beforeAll(() => {
		Element.prototype.scrollIntoView = jest.fn();
		Element.prototype.hasPointerCapture = jest.fn(() => false);
		Element.prototype.releasePointerCapture = jest.fn();
	});

	test("an existing condition fills the draft", () => {
		renderEditor(["kzn"]);

		expect(screen.getByRole("combobox").textContent).toContain("1. Город");
		expect(checkbox("Москва").getAttribute("aria-checked")).toBe("false");
		expect(checkbox("Казань").getAttribute("aria-checked")).toBe("true");
	});

	test("ticking a checkbox writes nothing until save", () => {
		const { onSave, onRemove, onCancel } = renderEditor(["kzn"]);

		fireEvent.click(checkbox("Москва"));

		expect(checkbox("Москва").getAttribute("aria-checked")).toBe("true");
		expect(onSave).not.toHaveBeenCalled();
		expect(onRemove).not.toHaveBeenCalled();
		expect(onCancel).not.toHaveBeenCalled();
	});

	test("save writes the selected ids in option order", () => {
		const { onSave } = renderEditor(["kzn"]);

		fireEvent.click(checkbox("Москва"));
		fireEvent.click(button(t("save")));

		expect(onSave).toHaveBeenCalledWith(["msk", "kzn"]);
	});

	test("cancel only asks to close and keeps the value", () => {
		const { onSave, onRemove, onCancel } = renderEditor(["kzn"]);

		fireEvent.click(checkbox("Москва"));
		fireEvent.click(button(t("cancel")));

		expect(onCancel).toHaveBeenCalledTimes(1);
		expect(onSave).not.toHaveBeenCalled();
		expect(onRemove).not.toHaveBeenCalled();
	});

	test("switching the source changes only the draft and comes back to the saved choice", () => {
		const { onSave, onRemove } = renderEditor(["kzn"]);

		chooseSource("2. Офис");
		expect(checkbox("Первый").getAttribute("aria-checked")).toBe("false");
		expect(onSave).not.toHaveBeenCalled();
		expect(onRemove).not.toHaveBeenCalled();

		chooseSource("1. Город");
		expect(checkbox("Казань").getAttribute("aria-checked")).toBe("true");
	});

	test("an empty choice blocks save and shows the error", () => {
		const { onSave } = renderEditor(["kzn"]);

		fireEvent.click(checkbox("Казань"));

		expect(button(t("save")).hasAttribute("disabled")).toBe(true);
		expect(screen.getByText(t("conditions.select-option"))).not.toBeNull();
		fireEvent.click(button(t("save")));
		expect(onSave).not.toHaveBeenCalled();
	});

	test("a new condition picks no question and shows no error until the user acts", () => {
		renderEditor(null);

		expect(screen.getByRole("combobox").textContent).toBe(t("conditions.source"));
		expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
		expect(screen.queryByText(t("conditions.select-option"))).toBeNull();
		expect(button(t("save")).hasAttribute("disabled")).toBe(true);
		expect(screen.queryByRole("button", { name: t("conditions.remove") })).toBeNull();

		chooseSource("1. Город");

		expect(screen.getAllByRole("checkbox")).toHaveLength(2);
		expect(screen.queryByText(t("conditions.select-option"))).toBeNull();
	});

	test("remove asks to clear the condition", () => {
		const { onRemove, onSave } = renderEditor(["kzn"]);

		fireEvent.click(button(t("conditions.remove")));

		expect(onRemove).toHaveBeenCalledTimes(1);
		expect(onSave).not.toHaveBeenCalled();
	});

	test("a broken condition drops dead ids from the draft", () => {
		const { onSave } = renderEditor(["kzn", "deleted"]);

		fireEvent.click(button(t("save")));

		expect(onSave).toHaveBeenCalledWith(["kzn"]);
	});

	test("shows the If and Then sections with the read-only action", () => {
		renderEditor(["kzn"]);

		expect(screen.getByRole("region", { name: t("conditions.if-title") })).not.toBeNull();
		const then = screen.getByRole("region", { name: t("conditions.then-title") });
		expect(then.textContent).toContain("Показать цель");
		expect(then.querySelector("button, input, [role=combobox]")).toBeNull();
		expect(screen.getByText(t("conditions.any-of"))).not.toBeNull();
	});
});
