import { formatLinksCount } from "@ext/conditions/logic/formatLinksCount";
import UiLanguage from "@ext/localization/core/model/Language";
import t from "@ext/localization/locale/translate";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { type ConditionLinkItem, ConditionLinksPopover } from "./ConditionLinksPopover";

const ITEMS: ConditionLinkItem[] = [
	{ key: "q", icon: "circle-help", title: "Вопрос 2 · Направления", actionLabel: "Перейти к вопросу" },
	{
		key: "a",
		icon: "circle-dot",
		title: "Ответ «Кредитование»",
		description: "Вопрос 2 · Направления",
		actionLabel: "Перейти к ответу",
	},
];

const flushTimers = () =>
	act(async () => {
		await new Promise((resolve) => setTimeout(resolve, 0));
	});

const pointerDown = (target: Element) => {
	const event = new MouseEvent("pointerdown", { bubbles: true, button: 0 });
	Object.defineProperty(event, "pointerType", { value: "mouse" });
	fireEvent(target, event);
};

const renderLinks = (items: ConditionLinkItem[] = ITEMS) => {
	const onSelect = jest.fn();
	const view = render(
		<TooltipProvider>
			<ConditionLinksPopover items={items} onSelect={onSelect} />
		</TooltipProvider>,
	);
	return { onSelect, view };
};

const trigger = () =>
	screen.getByRole("button", { name: t("conditions.links.shows-aria", { items: formatLinksCount(2) }) });

describe("ConditionLinksPopover", () => {
	test("renders nothing without linked items", () => {
		const { view } = renderLinks([]);
		expect(view.container.textContent).toBe("");
	});

	test("the trigger shows the count and names it for assistive tech", () => {
		renderLinks();

		expect(trigger().textContent).toBe(t("conditions.links.shows", { count: 2 }));
		expect(trigger().getAttribute("aria-expanded")).toBe("false");
		expect(trigger().getAttribute("aria-haspopup")).toBe("dialog");
	});

	test("lists question and answer targets with their titles", () => {
		renderLinks();
		fireEvent.click(trigger());

		expect(trigger().getAttribute("aria-expanded")).toBe("true");
		expect(trigger().getAttribute("aria-controls")).toBeTruthy();
		expect(screen.getByText(t("conditions.links.title"), { selector: "span" })).not.toBeNull();
		expect(screen.getByRole("button", { name: "Перейти к вопросу: Вопрос 2 · Направления" })).not.toBeNull();
		const answer = screen.getByRole("button", { name: "Перейти к ответу: Ответ «Кредитование»" });
		expect(answer.textContent).toContain("Вопрос 2 · Направления");
	});

	test("escape closes and returns focus to the trigger", async () => {
		const { onSelect } = renderLinks();
		fireEvent.click(trigger());

		fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
		await flushTimers();

		expect(screen.queryByRole("list")).toBeNull();
		expect(document.activeElement).toBe(trigger());
		expect(onSelect).not.toHaveBeenCalled();
	});

	test("a click outside closes without selecting", async () => {
		const { onSelect } = renderLinks();
		fireEvent.click(trigger());
		await flushTimers();

		pointerDown(document.body);
		await flushTimers();

		expect(screen.queryByRole("list")).toBeNull();
		expect(onSelect).not.toHaveBeenCalled();
	});

	test("choosing a target closes first and hands it over instead of refocusing the trigger", async () => {
		const { onSelect } = renderLinks();
		fireEvent.click(trigger());

		fireEvent.click(screen.getByRole("button", { name: "Перейти к ответу: Ответ «Кредитование»" }));
		expect(screen.queryByRole("list")).toBeNull();
		await flushTimers();

		expect(onSelect).toHaveBeenCalledWith(ITEMS[1]);
		expect(document.activeElement).not.toBe(trigger());
	});
});

describe("formatLinksCount", () => {
	test("uses Russian plural forms", () => {
		expect(formatLinksCount(1, UiLanguage.ru)).toBe("1 элемент");
		expect(formatLinksCount(2, UiLanguage.ru)).toBe("2 элемента");
		expect(formatLinksCount(5, UiLanguage.ru)).toBe("5 элементов");
		expect(formatLinksCount(21, UiLanguage.ru)).toBe("21 элемент");
	});

	test("uses natural English forms", () => {
		expect(formatLinksCount(1, UiLanguage.en)).toBe("1 item");
		expect(formatLinksCount(2, UiLanguage.en)).toBe("2 items");
		expect(formatLinksCount(21, UiLanguage.en)).toBe("21 items");
	});
});
