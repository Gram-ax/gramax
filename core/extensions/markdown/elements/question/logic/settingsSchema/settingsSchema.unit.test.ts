// biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers
import { FIELD_SETTINGS_SCHEMA } from "./field";
import { getQuestionSchema, getSchemaKeys, isFieldVisible, type SettingsContext } from "./index";

jest.mock("@ext/localization/locale/translate", () => {
	const actual = jest.requireActual("@ext/localization/locale/translate");
	const ru = jest.requireActual("@ext/localization/locale/locale.ru").default;
	const resolve = (key: string, values?: Record<string, string>) => {
		const text = key.split(".").reduce((node, part) => node?.[part], ru) ?? key;
		return Object.entries(values ?? {}).reduce(
			(result, [name, value]) => result.replace(`{{${name}}}`, value),
			text,
		);
	};
	return { __esModule: true, ...actual, default: resolve };
});

const context = (
	type: SettingsContext["type"],
	attrs: Record<string, unknown>,
	extra: Partial<SettingsContext> = {},
) => ({
	type,
	attrs,
	answers: [],
	columns: [],
	...extra,
});

const answers = (count: number) =>
	Array.from({ length: count }, (_, index) => ({ id: `a${index}`, title: `A${index}` }));
const columns = (count: number) =>
	Array.from({ length: count }, (_, index) => ({ id: `c${index}`, title: `C${index}` }));

describe("summaries", () => {
	test("match the examples of the task", () => {
		expect(
			getQuestionSchema("matrix").summary(context("matrix", { required: true }, { columns: columns(5) })),
		).toBe("5 значений · ответ в каждой строке");
		expect(getQuestionSchema("ranking").summary(context("ranking", {}, { answers: answers(6) }))).toBe(
			"Расположить все 6 элементов",
		);
		expect(
			getQuestionSchema("scale").summary(
				context("scale", { preset: "nps", min: 0, max: 10, minLabel: "Не рекомендую", maxLabel: "Рекомендую" }),
			),
		).toBe("0–10 · от «Не рекомендую» до «Рекомендую»");
		expect(getQuestionSchema("rating").summary(context("rating", {}))).toBe("5 звезд · целый шаг");
	});

	test("a rating with another icon counts icons", () => {
		expect(getQuestionSchema("rating").summary(context("rating", { icon: "heart", max: 7, step: 0.5 }))).toBe(
			"7 значков · половинный шаг",
		);
	});

	test("a number shows its range and unit", () => {
		expect(getQuestionSchema("number").summary(context("number", { min: 18, max: 99, unit: "лет" }))).toBe(
			"18–99 лет",
		);
		expect(getQuestionSchema("number").summary(context("number", {}))).toBe("Любое число");
	});
});

describe("contradictions", () => {
	test("max above min, correct answer in range", () => {
		const errors = getQuestionSchema("number").validate(
			context("number", { min: 10, max: 5, correctValue: 20, tolerance: -1 }),
		);
		expect(Object.keys(errors).sort()).toEqual(["correctValue", "max", "tolerance"]);
	});

	test("slider start outside the range", () => {
		expect(
			getQuestionSchema("slider").validate(context("slider", { min: 1, max: 20, initial: 25 })),
		).toHaveProperty("initial");
	});

	test("ranking limits", () => {
		const errors = getQuestionSchema("ranking").validate(
			context(
				"ranking",
				{ rankCount: 7, minRanked: 9 },
				{
					answers: [
						{ id: "a", title: "A", correctPosition: 1 },
						{ id: "b", title: "B", correctPosition: 1 },
					],
				},
			),
		);
		expect(Object.keys(errors)).toEqual(["rankCount"]);
	});

	test("matrix choices per row", () => {
		const errors = getQuestionSchema("matrix").validate(
			context("matrix", { multiple: true, minPerRow: 3, maxPerRow: 2 }, { columns: columns(4) }),
		);
		expect(errors).toHaveProperty("maxPerRow");
	});

	test("scale and rating sizes keep their errors", () => {
		expect(getQuestionSchema("scale").validate(context("scale", { min: 1, max: 888 }))).toEqual({
			max: "Не больше 10",
		});
		expect(getQuestionSchema("scale").validate(context("scale", { min: 1, max: 2 }))).toEqual({
			max: "Нужно не меньше 3 значений",
		});
		expect(getQuestionSchema("rating").validate(context("rating", { max: 888 }))).toEqual({
			max: "От 3 до 10",
		});
	});

	test("a correct scale value is checked against the applied scale", () => {
		expect(
			getQuestionSchema("scale").validate(context("scale", { min: 1, max: 888, correctValue: 400 })),
		).toHaveProperty("correctValue");
	});

	test("field regex and lengths", () => {
		const errors = FIELD_SETTINGS_SCHEMA.validate(context("text", { pattern: "([", minLength: 5, maxLength: 2 }));
		expect(Object.keys(errors).sort()).toEqual(["maxLength", "pattern"]);
	});
});

describe("visibility of settings", () => {
	test("correct answers are hidden in surveys", () => {
		const field = getQuestionSchema("number").fields.find((item) => item.key === "correctValue");
		expect(isFieldVisible(field, context("number", {}), true)).toBe(false);
		expect(isFieldVisible(field, context("number", {}), false)).toBe(true);
	});

	test("NPS hides the range and the correct value", () => {
		const nps = context("scale", { preset: "nps" });
		const visible = getQuestionSchema("scale")
			.fields.filter((field) => isFieldVisible(field, nps, false))
			.map((field) => field.key);
		expect(visible).not.toContain("max");
		expect(visible).not.toContain("correctValue");
	});

	test("per-row limits appear only with several choices", () => {
		const keys = (attrs: Record<string, unknown>) =>
			getQuestionSchema("matrix")
				.fields.filter((field) => isFieldVisible(field, context("matrix", attrs), false))
				.map((field) => field.key);
		expect(keys({})).not.toContain("minPerRow");
		expect(keys({ multiple: true })).toContain("minPerRow");
	});
});

test("compatible keys keep the range between number and slider but not the unit for a scale", () => {
	expect(getSchemaKeys("slider").has("min")).toBe(true);
	expect(getSchemaKeys("slider").has("unit")).toBe(true);
	expect(getSchemaKeys("scale").has("unit")).toBe(false);
	expect(getSchemaKeys("matrix").has("columns")).toBe(true);
	expect([...getSchemaKeys("date")]).toEqual(["pinned"]);
});

test("questions with options can shuffle them and keep it between option types", () => {
	for (const type of ["one", "many", "select", "ranking", "matrix"] as const)
		expect(getSchemaKeys(type).has("shuffle")).toBe(true);
	expect(getSchemaKeys("text").has("shuffle")).toBe(false);
});

test("every number and text setting has a placeholder", () => {
	for (const type of ["number", "slider", "scale", "rating", "ranking", "matrix"] as const) {
		for (const field of getQuestionSchema(type).fields) {
			if (field.kind === "number" || field.kind === "text") {
				expect(field.placeholder(context(type, {}, { answers: answers(3), columns: columns(3) }))).toBeTruthy();
			}
		}
	}
});

test("labels and correct choices are not in the popover", () => {
	const keys = ["scale", "rating", "ranking", "matrix", "slider"].flatMap((type) =>
		getQuestionSchema(type as never).fields.map((field) => `${type}.${field.key}`),
	);
	expect(keys).not.toEqual(
		expect.arrayContaining(["scale.minLabel", "rating.maxLabel", "scale.correctValue", "slider.correctValue"]),
	);
	expect(keys.some((key) => key.endsWith("correctPosition") || key.endsWith("correctColumn"))).toBe(false);
});

test("required stays in the toolbar and is not repeated in the popover", () => {
	for (const type of ["number", "slider", "scale", "rating", "ranking", "matrix"] as const) {
		expect(getQuestionSchema(type).fields.map((field) => field.key)).not.toContain("required");
	}
});

test("select options keep the type of the attribute they write", () => {
	const option = (type: "rating" | "scale" | "matrix", key: string) => {
		const field = getQuestionSchema(type).fields.find((item) => item.key === key);
		return field.kind === "select" ? field.options.map((item) => item.value) : [];
	};
	expect(option("rating", "step")).toEqual([0.5]);
	expect(option("scale", "min")).toEqual([0, 1]);
	expect(option("matrix", "multiple")).toEqual([true]);
});
