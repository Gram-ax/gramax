import { ConditionEditor } from "@ext/conditions/components/ConditionEditor";
import t from "@ext/localization/locale/translate";
import type { ConditionTarget } from "@ext/markdown/elements/question/edit/logic/conditions";
import { render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { type QuizConditionTarget, quizConditionAction, quizConditionTargetLabel } from "./useConditionParents";

const renderFor = (kind: QuizConditionTarget, target: ConditionTarget) =>
	render(
		<TooltipProvider>
			<ConditionEditor
				action={quizConditionAction(kind, target)}
				onCancel={jest.fn()}
				onRemove={jest.fn()}
				onSave={jest.fn()}
				sources={[]}
				target={quizConditionTargetLabel(target)}
				value={null}
			/>
		</TooltipProvider>,
	);

const thenSection = () => screen.getByRole("region", { name: t("conditions.then-title") });

describe("quiz condition editor", () => {
	test("a question target shows the show-this-question action", () => {
		renderFor("question", { ordinal: 2, title: "Направления" });

		expect(thenSection().textContent).toContain(t("editor.question.condition.show-question"));
		expect(screen.getByText(`${t("quiz.info.question")} 2 · Направления`)).not.toBeNull();
	});

	test("an answer target names the answer", () => {
		renderFor("answer", { ordinal: 2, title: "Направления", answerTitle: "Кредитование" });

		expect(thenSection().textContent).toContain(
			t("editor.question.condition.show-answer", { title: "Кредитование" }),
		);
		expect(thenSection().textContent).toContain("Кредитование");
	});

	test("an untitled question is named by its position", () => {
		renderFor("question", { ordinal: 4, title: "" });

		expect(screen.getByText(`${t("quiz.info.question")} 4`)).not.toBeNull();
	});
});
