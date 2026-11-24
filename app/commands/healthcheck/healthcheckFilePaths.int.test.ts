import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import healthcheck from "@app/commands/healthcheck";
import getApp from "@app/node/app";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import { findBlockingArticles, resolveErrorCheckLevels } from "@ext/healthcheck/logic/errorCheckLevels";
import User from "@ext/security/logic/User/User";

let root: string;
let app: Application;
let ctx: Context;

const write = (path: string, content: string) => {
	mkdirSync(dirname(join(root, path)), { recursive: true });
	writeFileSync(join(root, path), content);
};

const untitledPaths = async (catalogName: string, filePaths?: string[]) => {
	const { errors } = await healthcheck.do({ ctx, catalogName, filePaths });
	return errors.title.map((error) => error.args.filePath ?? error.args.logicPath).sort();
};

describe("healthcheck over a list of files on a real catalog", () => {
	beforeAll(async () => {
		root = mkdtempSync(join(tmpdir(), "gx-healthcheck-"));
		process.env.ROOT_PATH = root;
		write("docs/.doc-root.yaml", "title: Docs\n");
		write("docs/titled.md", "---\ntitle: Тарифы\n---\n\nТекст.\n");
		write("docs/untitled.md", "---\norder: 2\n---\n\nСтатья без названия.\n");
		write("docs/heading.md", "---\norder: 3\n---\n\n# Возврат платежа\n\nНазвание из заголовка.\n");
		write("docs/hidden.md", "---\norder: 4\nhidden: true\n---\n\nСкрытая статья без названия.\n");
		write("docs/section/_index.md", "---\norder: 5\n---\n\nРаздел без названия.\n");
		write("intl/.doc-root.yaml", "title: Intl\nlanguage: ru\nsupportedLanguages:\n  - ru\n  - en\n");
		write("intl/a.md", "---\norder: 1\n---\n\n# Тарифы\n\nТекст.\n");
		write("intl/c.md", "---\norder: 3\n---\n\nОригинал без названия.\n");
		write("intl/b.md", "---\ntitle: Возврат\norder: 2\n---\n\nТекст.\n");
		write("intl/en/_index.md", "\n");
		write("intl/en/a.md", "---\norder: 1\n---\n\n\n");
		write("intl/en/b.md", "---\norder: 2\n---\n\nRefunds are translated, the title is not.\n");

		app = await getApp();
		ctx = { ...(await app.contextFactory.fromWeb({ language: "ru" })), user: new User() };
		Reflect.set(healthcheck, "_app", app);
	});

	afterAll(() => {
		rmSync(root, { recursive: true, force: true });
		delete global.app;
	});

	test("reports the listed articles without a title by their requested path, skipping unknown files", async () => {
		const paths = ["titled.md", "untitled.md", "heading.md", "hidden.md", "section/_index.md", "gone.md", "x.png"];
		expect(await untitledPaths("docs", paths)).toEqual(["hidden.md", "section/_index.md", "untitled.md"]);
	});

	test("checks only the listed articles", async () => {
		expect(await untitledPaths("docs", ["titled.md", "untitled.md"])).toEqual(["untitled.md"]);
	});

	test("an empty list reports nothing", async () => {
		expect(await untitledPaths("docs", [])).toEqual([]);
	});

	test("copies in another language take their original's title: only an original without one is an error", async () => {
		const paths = ["a.md", "b.md", "c.md", "en/_index.md", "en/a.md", "en/b.md"];
		expect(await untitledPaths("intl", paths)).toEqual(["c.md"]);
	});

	test("the publish refuses the selected articles an error rule finds something in", async () => {
		const { errors } = await healthcheck.do({
			ctx,
			catalogName: "docs",
			filePaths: ["heading.md", "untitled.md", "titled.md"],
		});
		expect(findBlockingArticles(errors, resolveErrorCheckLevels({ title: "error" }))).toEqual(["untitled.md"]);
		expect(findBlockingArticles(errors, resolveErrorCheckLevels({}))).toEqual([]);
	});
});
