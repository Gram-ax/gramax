import type { ConditionSource } from "@ext/conditions/logic/types";
import t from "@ext/localization/locale/translate";
import { fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { ConditionSummary } from "./ConditionSummary";

const SOURCES: ConditionSource[] = [
	{
		id: "q1",
		title: "Вопрос",
		options: [
			{ id: "yes", title: "Да" },
			{ id: "no", title: "Нет" },
			{ id: "unsure", title: "Затрудняюсь ответить" },
		],
	},
];

const renderSummary = (value: string[] | null) =>
	render(
		<TooltipProvider>
			<ConditionSummary
				action={{ icon: "eye", label: "Показать цель" }}
				lead="Показывается, если"
				onChange={jest.fn()}
				sources={SOURCES}
				target="Цель"
				tone="block"
				value={value}
			/>
		</TooltipProvider>,
	).container;

describe("ConditionSummary", () => {
	test("renders nothing without a condition", () => {
		expect(renderSummary(null).textContent).toBe("");
		expect(renderSummary([]).textContent).toBe("");
	});

	test("names the source and the answer", () => {
		const container = renderSummary(["no"]);

		expect(container.textContent).toContain("Показывается, если «Вопрос» — «Нет»");
	});

	test("joins several answers with an explicit or", () => {
		const or = t("conditions.or");

		const container = renderSummary(["no", "unsure"]);

		expect(container.textContent).toContain(`Показывается, если «Вопрос» — «Нет» ${or} «Затрудняюсь ответить»`);
	});

	test("the edit action opens the editor", () => {
		renderSummary(["no"]);

		fireEvent.click(screen.getByRole("button", { name: t("conditions.edit") }));

		expect(screen.getByRole("checkbox", { name: "Нет" }).getAttribute("aria-checked")).toBe("true");
	});

	test("a broken condition shows the error with a Fix action that opens the editor", () => {
		const container = renderSummary(["no", "deleted"]);

		expect(container.textContent).toContain(t("conditions.broken"));
		expect(container.querySelector("svg, [data-icon]")).not.toBeNull();
		fireEvent.click(screen.getByRole("button", { name: t("conditions.fix") }));

		expect(screen.getByRole("button", { name: t("save") })).not.toBeNull();
	});

	test("with a reveal handler the text shows the source and editing stays a separate action", () => {
		const onReveal = jest.fn();
		render(
			<TooltipProvider>
				<ConditionSummary
					action={{ icon: "eye", label: "Показать цель" }}
					lead="Показывается, если"
					onChange={jest.fn()}
					onReveal={onReveal}
					sources={SOURCES}
					target="Цель"
					tone="inline"
					value={["no"]}
				/>
			</TooltipProvider>,
		);

		fireEvent.click(
			screen.getByRole("button", { name: `${t("conditions.show-source")}: Показывается, если «Вопрос» — «Нет»` }),
		);
		expect(onReveal).toHaveBeenCalledTimes(1);
		expect(screen.queryByRole("checkbox")).toBeNull();

		fireEvent.click(screen.getByRole("button", { name: t("conditions.edit") }));
		expect(screen.getByRole("checkbox", { name: "Нет" })).not.toBeNull();
	});
});
