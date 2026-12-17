import { isArticleCommentsOn, isArticleRatingOn } from "./articleRating";

const on = { gesUrl: "https://ges", modules: { feedback: true } };

describe.each([
	["isArticleRatingOn", isArticleRatingOn, "rating", "comments"],
	["isArticleCommentsOn", isArticleCommentsOn, "comments", "rating"],
] as const)("%s", (_, isOn, feature, other) => {
	test("is on for a GES portal with the module on and nothing turned off", () => {
		expect(isOn(on)).toBe(true);
	});

	test.each([
		["no GES", { ...on, gesUrl: undefined }],
		["the module off", { ...on, modules: { feedback: false } }],
		["no module list", { ...on, modules: undefined }],
		["a version page", { ...on, resolvedVersion: { name: "v1" } }],
		["the catalog turning the feature off", { ...on, portal: { [feature]: false } }],
	])("is off with %s", (_, input) => {
		expect(isOn(input)).toBe(false);
	});

	test("stays on when only the other portal switches are off", () => {
		expect(isOn({ ...on, portal: { [other]: false, download: false } })).toBe(true);
	});
});
