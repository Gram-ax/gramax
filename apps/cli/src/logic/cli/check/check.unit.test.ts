import type { CatalogErrors } from "@ext/healthcheck/logic/Healthcheck";
import { transformCatalogErrors } from "./index";

const error = (logicPath: string, value: string) => ({
	code: "InvalidRef",
	message: "",
	args: { value, logicPath, title: logicPath, editorLink: "" },
});

const empty = (): CatalogErrors =>
	({
		title: [],
		markup: [],
		links: [],
		unsupported: [],
		images: [],
		diagrams: [],
		icons: [],
		comments: [],
		aliases: [],
	}) as CatalogErrors;

test("Missing title is reported but does not count as a failing problem", () => {
	const errors = empty();
	errors.title.push(error("a", "Add a title"));
	const result = transformCatalogErrors(errors, true);
	expect(result.totalErrors).toBe(0);
	expect(result.totalWarnings).toBe(1);
	expect(result.resourcesErrors[0].errors.title).toEqual(["Add a title"]);
});

test("the previous groups still fail the check", () => {
	const errors = empty();
	errors.links.push(error("a", "missing.md"));
	errors.title.push(error("a", "Add a title"));
	const result = transformCatalogErrors(errors, true);
	expect(result.totalErrors).toBe(1);
	expect(result.totalWarnings).toBe(1);
});
