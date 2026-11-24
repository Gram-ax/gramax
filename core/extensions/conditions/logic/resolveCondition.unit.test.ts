import type { ConditionSource } from "@ext/conditions/logic/types";
import { findConditionSource, resolveCondition } from "./resolveCondition";

const city: ConditionSource = {
	id: "q-city",
	title: "Город",
	ordinal: 1,
	options: [
		{ id: "msk", title: "Москва" },
		{ id: "kzn", title: "Казань" },
	],
};
const lead: ConditionSource = {
	id: "q-source",
	title: "Источник",
	ordinal: 3,
	options: [{ id: "lead", title: "Лид" }],
};
const sources = [city, lead];

describe("resolveCondition", () => {
	test("groups options of one source", () => {
		expect(resolveCondition(sources, ["msk", "kzn"])).toEqual({
			broken: false,
			groups: [{ source: city, options: city.options }],
		});
	});

	test("keeps groups in value order across sources", () => {
		expect(resolveCondition(sources, ["lead", "msk"])).toEqual({
			broken: false,
			groups: [
				{ source: lead, options: lead.options },
				{ source: city, options: [city.options[0]] },
			],
		});
	});

	test("is broken when any option is missing", () => {
		expect(resolveCondition(sources, ["msk", "deleted"])).toEqual({ broken: true });
	});
});

describe("findConditionSource", () => {
	test("finds the source owning a live option and ignores dead ids", () => {
		expect(findConditionSource(sources, ["deleted", "kzn"])).toBe(city);
		expect(findConditionSource(sources, ["deleted"])).toBeUndefined();
		expect(findConditionSource(sources, null)).toBeUndefined();
	});
});
