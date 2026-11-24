/** @jest-environment node */
import { validateHtmlWidget } from "./html/validateHtmlWidget";
import { layoutWidgets, sectionWidgets, validateHomeSections } from "./validateHomeSections";
import { MAX_WIDGETS, MAX_WIDGETS_SIZE } from "./validation";

// Validators return `null` for a valid widget and an error otherwise.
const ok = (result: unknown) => expect(result).toBeNull();
const bad = (result: unknown) => expect(result).not.toBeNull();

describe("validateHtmlWidget", () => {
	const block = (html: string, size = { w: 2, h: 2 }) => ({
		type: "widget" as const,
		id: "h",
		widget: "html" as const,
		...size,
		props: { html },
	});

	test("html code passes", () => ok(validateHtmlWidget(block("<p>Hi</p>"))));
	test("an https iframe passes", () => ok(validateHtmlWidget(block('<iframe src="https://a.ru/x"></iframe>'))));
	test("empty code passes", () => ok(validateHtmlWidget(block(""))));
	test("an http iframe fails", () => bad(validateHtmlWidget(block('<iframe src="http://a.ru"></iframe>'))));
	test("long code passes", () => ok(validateHtmlWidget(block("x".repeat(100_000)))));
	test("code over the limit fails before parsing", () => bad(validateHtmlWidget(block("<iframe".repeat(20_000)))));
	test("non-string code fails", () => bad(validateHtmlWidget(block(null))));
	test("code GES Cloud could not read passes", () => ok(validateHtmlWidget({ ...block(""), props: {} })));
	test("1 × 1 passes", () => ok(validateHtmlWidget(block("<p>Hi</p>", { w: 1, h: 2 }))));
});

const homeLink = (over: object = {}) => ({ title: "T", url: "https://example.com", ...over });
const links = (rows = [homeLink()]) => ({
	type: "widget" as const,
	widget: "content" as const,
	id: "12345678-1234-1234-1234-123456789abc",
	w: 1,
	h: 2,
	props: {
		document: {
			type: "doc",
			content: rows.map(({ title, url }) => ({
				type: "paragraph",
				content: [{ type: "text", text: title, marks: [{ type: "link", attrs: { href: url } }] }],
			})),
		},
	},
});

describe("validateHomeSections", () => {
	test.each([
		null,
		{},
		[{ id: "s", items: null }],
		[{ id: "s", items: [null] }],
		[{ id: "s", items: [{ type: "widget", id: "w" }] }],
	])("rejects malformed input without throwing: %j", (value) => {
		expect(validateHomeSections(value)).not.toBeNull();
	});
	test("rejects widgets hidden in folders", () => {
		expect(
			validateHomeSections([
				{
					id: "s",
					items: [
						{
							type: "folder",
							id: "f",
							items: [],
							children: [{ type: "widget", widget: "html", id: "w", props: { html: "" } }],
						},
					],
				},
			]),
		).not.toBeNull();
	});
	test("shared widgets do not consume the personal widget limit", () => {
		const shared = Array.from({ length: MAX_WIDGETS + 1 }, (_, i) => ({
			...links(),
			id: `shared-${i}`,
			shared: true,
		}));
		expect(validateHomeSections([{ id: "s", items: [...shared, links()] }])).toBeNull();
	});
	test("returns the first broken widget in on-screen order", () => {
		const sections = [
			{ id: "s1", items: [links()] },
			{
				id: "s2",
				items: [
					{ ...links([homeLink({ url: "javascript:1" })]), id: "first-bad" },
					{ ...links([homeLink({ url: "javascript:2" })]), id: "second-bad" },
				],
			},
		];

		expect(validateHomeSections(sections as never)).toEqual({ widgetId: "first-bad", sectionId: "s2" });
	});

	test("an unknown widget kind or item type is broken", () => {
		const unknownKind = { type: "widget", id: "w", widget: "poll", w: 1, h: 2, props: {} };
		const unknownType = { type: "banner", id: "b" };

		expect(validateHomeSections([{ id: "s", items: [unknownKind] }] as never)).toEqual({
			widgetId: "w",
			sectionId: "s",
		});
		expect(validateHomeSections([{ id: "s", items: [unknownType] }] as never)).toEqual({
			widgetId: "b",
			sectionId: "s",
		});
	});

	test("the widget that crosses the count limit is broken", () => {
		const many = Array.from({ length: MAX_WIDGETS + 1 }, (_, index) => ({
			...links(),
			id: `w${index}`,
			widget: "html",
			props: { html: "" },
		}));

		expect(validateHomeSections([{ id: "s", items: many }] as never)).toEqual({
			widgetId: `w${MAX_WIDGETS}`,
			sectionId: "s",
		});
	});

	test("the widget that crosses the size limit is broken", () => {
		const htmlSize = 2_000_000;
		const html = "A".repeat(htmlSize - 100);
		const count = Math.floor(MAX_WIDGETS_SIZE / htmlSize) + 1;
		const items = Array.from({ length: count }, (_, index) => ({
			type: "widget",
			id: `i${index}`,
			widget: "html",
			w: 2,
			h: 4,
			props: { html },
		}));

		const sections = [{ id: "s", items }] as never;
		expect(validateHomeSections(sections, sectionWidgets(sections))).toEqual({
			widgetId: `i${count - 1}`,
			sectionId: "s",
		});
	});

	test("returns null when every widget is valid", () => {
		expect(validateHomeSections([{ id: "s1", items: [links()] }] as never)).toBeNull();
	});

	describe("only what the session changed", () => {
		const brokenLinks = (id = "l") => ({ ...links([homeLink({ url: "javascript:1" })]), id });

		test("a broken widget equal to the one before the edit passes", () => {
			const sections = [{ id: "s1", items: [brokenLinks()] }] as never;
			expect(validateHomeSections(sections, sectionWidgets(sections))).toBeNull();
		});

		test("a broken widget that the session changed fails", () => {
			const before = [{ id: "s1", items: [brokenLinks()] }] as never;
			const after = [
				{
					id: "s1",
					items: [{ ...brokenLinks(), props: links([homeLink({ url: "javascript:changed" })]).props }],
				},
			] as never;
			expect(validateHomeSections(after, sectionWidgets(before))).toEqual({ widgetId: "l", sectionId: "s1" });
		});

		test("a broken widget added in the session fails", () => {
			const sections = [{ id: "s1", items: [brokenLinks()] }] as never;
			expect(validateHomeSections(sections, sectionWidgets([] as never))).toEqual({
				widgetId: "l",
				sectionId: "s1",
			});
		});

		test("a broken widget moved to another section still passes", () => {
			const before = [
				{ id: "s1", items: [brokenLinks()] },
				{ id: "s2", items: [] },
			] as never;
			const after = [
				{ id: "s1", items: [] },
				{ id: "s2", items: [brokenLinks()] },
			] as never;
			expect(validateHomeSections(after, sectionWidgets(before))).toBeNull();
		});

		test("a broken shared widget passes without a predecessor", () => {
			const sections = [{ id: "s1", items: [{ ...brokenLinks(), shared: true }] }] as never;
			expect(validateHomeSections(sections)).toBeNull();
		});

		test("a widget of the saved layout is the predecessor on the server", () => {
			const saved = [{ type: "section", id: "s1", title: "S", items: [brokenLinks()] }] as never;
			const sections = [{ id: "s1", items: [brokenLinks()] }] as never;
			expect(validateHomeSections(sections, layoutWidgets(saved))).toBeNull();
		});

		test("an HTML widget GES Cloud could not read can be resized, but only to an allowed size", () => {
			const unreadable = { type: "widget", id: "h", widget: "html", w: 2, h: 2, props: {} };
			const before = [{ id: "s1", items: [unreadable] }] as never;
			const resized = [{ id: "s1", items: [{ ...unreadable, w: 4, h: 4 }] }] as never;
			const misfit = [{ id: "s1", items: [{ ...unreadable, h: 3 }] }] as never;
			expect(validateHomeSections(resized, sectionWidgets(before))).toBeNull();
			expect(validateHomeSections(misfit, sectionWidgets(before))).toEqual({ widgetId: "h", sectionId: "s1" });
		});
	});
});
