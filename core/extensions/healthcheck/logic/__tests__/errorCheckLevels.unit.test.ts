import { CatalogErrorGroups } from "@core/FileStructue/Catalog/CatalogErrorGroups";
import {
	findBlockingArticles,
	resolveErrorCheckLevels,
	withoutIgnoredRules,
} from "@ext/healthcheck/logic/errorCheckLevels";
import type { CatalogErrors } from "@ext/healthcheck/logic/Healthcheck";

const error = (filePath?: string) => ({
	code: "InvalidRef",
	message: "",
	args: { value: "v", title: "", logicPath: "", editorLink: "", filePath },
});

test("without a configuration every rule is a warning", () => {
	const levels = resolveErrorCheckLevels(undefined);
	expect(Object.keys(levels)).toEqual(Object.keys(CatalogErrorGroups));
	expect(new Set(Object.values(levels))).toEqual(new Set(["warning"]));
});

test("a configured level wins, an unknown level or rule falls back to a warning", () => {
	const config = { title: "error", links: "ignore", icons: "fatal", unknown: "error" } as never;
	const levels = resolveErrorCheckLevels(config);
	expect(levels.title).toBe("error");
	expect(levels.links).toBe("ignore");
	expect(levels.icons).toBe("warning");
	expect("unknown" in levels).toBe(false);
});

test("an ignored rule finds nothing", () => {
	const errors = { title: [error("a.md")], links: [error("b.md")] } as unknown as CatalogErrors;
	const result = withoutIgnoredRules(errors, resolveErrorCheckLevels({ links: "ignore" }));
	expect(result.title).toHaveLength(1);
	expect(result.links).toEqual([]);
});

test("only error rules block the publish, each article once", () => {
	const errors = {
		title: [error("a.md"), error("b.md")],
		markup: [error("a.md")],
		links: [error("c.md"), error(undefined)],
	} as Partial<CatalogErrors>;
	expect(findBlockingArticles(errors, resolveErrorCheckLevels({ title: "error", markup: "error" }))).toEqual([
		"a.md",
		"b.md",
	]);
	expect(findBlockingArticles(errors, resolveErrorCheckLevels({}))).toEqual([]);
});
