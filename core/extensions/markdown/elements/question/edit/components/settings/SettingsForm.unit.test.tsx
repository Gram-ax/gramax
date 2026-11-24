// biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers
import { getQuestionSchema } from "@ext/markdown/elements/question/logic/settingsSchema";
import { fireEvent, render, screen } from "@testing-library/react";
import { SettingsForm } from "./SettingsForm";

jest.mock("@ext/localization/locale/translate", () => ({
	__esModule: true,
	default: (key: string) => key,
	pluralize: (count: number) => String(count),
}));

const renderForm = (attrs: Record<string, unknown>, isSurvey = false) => {
	const onChange = jest.fn();
	const schema = getQuestionSchema("number");
	const context = { type: "number" as const, attrs, answers: [], columns: [] };
	render(
		<SettingsForm
			context={context}
			errors={schema.validate(context)}
			isSurvey={isSurvey}
			onChange={onChange}
			schema={schema}
		/>,
	);
	return onChange;
};

describe("SettingsForm", () => {
	test("groups the settings and hides the correct answer in a survey", () => {
		renderForm({}, true);
		expect(screen.getByRole("region", { name: "editor.question.settings.groups.field" })).toBeTruthy();
		expect(screen.getByRole("region", { name: "editor.question.settings.groups.limits" })).toBeTruthy();
		expect(screen.queryByRole("region", { name: "editor.question.settings.groups.correct" })).toBeNull();
	});

	test("commits a number when the author leaves the field", () => {
		const onChange = renderForm({});
		const min = screen.getByLabelText("editor.question.numeric.min");
		fireEvent.change(min, { target: { value: "18" } });
		fireEvent.blur(min);
		expect(onChange).toHaveBeenCalledWith({ min: 18 });
	});

	test("shows a contradiction under its field", () => {
		renderForm({ min: 10, max: 5 });
		const max = screen.getByLabelText("editor.question.numeric.max");
		expect(max.getAttribute("aria-invalid")).toBe("true");
		expect(document.getElementById(max.getAttribute("aria-describedby"))?.textContent).toBe(
			"editor.question.settings.errors.max-above-min",
		);
	});
});
