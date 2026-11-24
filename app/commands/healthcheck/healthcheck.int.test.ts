import { createCommands } from "@app/commands";
import { getConfig } from "@app/config/AppConfig";
import * as environment from "@app/resolveModule/env";
import type Application from "@app/types/Application";
import getApp from "@app/web/app";
import type Context from "@core/Context/Context";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import Path from "@core/FileProvider/Path/Path";
import CookieMock from "@ext/wordExport/tests/CookieMock";
import { resolve } from "path";

process.env.ROOT_PATH = resolve(__dirname, "healthcheck_tests");
const p = (s: string) => new Path(s);
const dfp = new DiskFileProvider(p(process.env.ROOT_PATH));

let app: Application;
let commands: ReturnType<typeof createCommands>;
let ctx: Context;

describe("healthcheck", () => {
	beforeAll(async () => {
		await dfp.delete(p("."));
		await dfp.write(p("docs/.doc-root.yaml"), "title: Docs\n");
		await dfp.write(p("docs/article.md"), "---\ntitle: Article\n---\n\n![](./missing.png)\n");
		delete global.app;
		delete global.commands;
		delete global.config;
		getConfig().isReadOnly = false;
		app = await getApp();
		commands = createCommands(app);
		ctx = { ...(await app.contextFactory.fromWeb({ language: "ru" })), cookie: new CookieMock("") };
	});

	afterAll(async () => {
		await dfp.delete(p("."));
		delete global.app;
		delete global.commands;
		delete global.config;
	});

	test("links a broken resource to the web editor set in Settings", async () => {
		await commands.updateSetting.do({
			ctx,
			level: "workspace",
			settings: { "services.web-editor.endpoint": "https://editor.example.com/" },
		});

		const { errors } = await commands.healthcheck.do({ ctx, catalogName: "docs" });

		expect(errors.images.map((error) => error.args.editorLink)).toEqual([
			"https://editor.example.com/-/-/-/-/docs/article",
		]);
	});

	test.each([
		[undefined, "https://company.example/-/-/-/-/docs/article"],
		["https://explicit.example/", "https://explicit.example/-/-/-/-/docs/article"],
	])("uses the browser domain unless WEB_EDITOR_URL is set (%s)", async (webEditorUrl, expected) => {
		await commands.updateSetting.do({
			ctx,
			level: "workspace",
			settings: { "services.web-editor.endpoint": "https://stored.example/" },
		});
		app.wm.current().yaml().set("webEditorUrl", webEditorUrl);
		const executingEnvironment = jest.spyOn(environment, "getExecutingEnvironment").mockReturnValue("web");
		try {
			const { errors } = await commands.healthcheck.do({
				ctx: { ...ctx, domain: "https://company.example" },
				catalogName: "docs",
			});
			expect(errors.images.map((error) => error.args.editorLink)).toEqual([expected]);
		} finally {
			executingEnvironment.mockRestore();
		}
	});
});
