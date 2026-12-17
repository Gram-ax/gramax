import type { CommandTree } from "@app/commands";
import type Application from "@app/types/Application";
import type ApiRequest from "@core/Api/ApiRequest";
import type ApiResponse from "@core/Api/ApiResponse";
import ApiMiddleware from "@core/Api/middleware/ApiMiddleware";
import { MainMiddleware } from "@core/Api/middleware/MainMiddleware";
import type Query from "@core/Api/Query";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import parseContent from "@core/FileStructue/Article/parseContent";
import ResourceManager from "@core/Resource/ResourceManager";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import { TableDB } from "@ext/tableDB/table";
import type WorkspaceManager from "@ext/workspace/WorkspaceManager";
import getDbDiagram from "./getDbDiagram";

jest.mock("@core/FileStructue/Article/parseContent", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: jest.fn(async () => undefined),
}));

const createCommand = (files: Record<string, string>, options: { hasArticle?: boolean; parsedNull?: boolean } = {}) => {
	const { hasArticle = true, parsedNull = false } = options;
	const fp = {
		storageId: "local",
		read: async (path: Path) => {
			if (!(path.value in files)) throw new Error(`ENOENT: ${path.value}`);
			return files[path.value];
		},
		exists: async (path: Path) => path.value in files,
		getItemRef: (path: Path) => ({ storageId: "local", path }),
	};

	const tablesManager = new TableDB({ parse: jest.fn() } as never);
	const current = jest.fn(() => ({
		path: () => "/db-diagram-test",
		getFileProvider: () => fp,
		getCatalog: async (name: string) => (name === "info-digest" ? catalog : null),
	}));
	tablesManager.mountWorkspaceManager({
		current,
		onCatalogChange: () => undefined,
	} as unknown as WorkspaceManager);

	const resourceManager = new ResourceManager(fp as never, Path.empty, new Path("info-digest"));
	const article = hasArticle
		? {
				ref: { path: new Path("info-digest/a.md") },
				parsedContent: {
					read: async (
						fn: (p: { parsedContext: { getResourceManager: () => ResourceManager } } | null) => unknown,
					) => fn(parsedNull ? null : { parsedContext: { getResourceManager: () => resourceManager } }),
				},
			}
		: null;

	const catalog = {
		name: "info-digest",
		basePath: new Path("info-digest"),
		perms: { enough: () => true },
		findItemByItemPath: jest.fn(() => article),
	};

	const cmd = Object.create(getDbDiagram) as typeof getDbDiagram;
	Reflect.set(cmd, "_app", {
		wm: { current },
		tablesManager,
		parser: {},
		parserContextFactory: {},
	});

	return { cmd, catalog, current };
};

describe("dbDiagram command", () => {
	const ctx = {
		ui: "en",
		user: {
			isLogged: false,
			workspacePermission: { someEnough: () => true },
			catalogPermission: { enough: () => true },
		},
	} as unknown as Context;

	beforeEach(() => {
		(parseContent as jest.Mock).mockClear();
	});

	test("returns undefined without parsing when Bugsnag probe omits path", async () => {
		const { cmd } = createCommand({});
		const params = cmd.params(
			ctx,
			{
				catalogName: "info-digest",
				articlePath: "info-digest/a.md",
				pdf: "/x/../../../../../../../etc/passwd",
			} as unknown as Query,
			undefined,
		);

		await expect(cmd.do(params)).resolves.toBeUndefined();
		expect(parseContent).not.toHaveBeenCalled();
	});

	test.each<[string, Record<string, unknown>]>([
		["missing catalogName", { articlePath: "info-digest/a.md", path: "./d.yaml" }],
		["empty catalogName", { catalogName: " ", articlePath: "info-digest/a.md", path: "./d.yaml" }],
		["array catalogName", { catalogName: ["info-digest"], articlePath: "info-digest/a.md", path: "./d.yaml" }],
		["missing articlePath", { catalogName: "info-digest", path: "./d.yaml" }],
		["empty articlePath", { catalogName: "info-digest", articlePath: "", path: "./d.yaml" }],
		["missing path", { catalogName: "info-digest", articlePath: "info-digest/a.md" }],
		["empty path", { catalogName: "info-digest", articlePath: "info-digest/a.md", path: "" }],
		["array path", { catalogName: "info-digest", articlePath: "info-digest/a.md", path: ["./d.yaml"] }],
	])("returns undefined for invalid query (%s)", async (_label, query) => {
		const { cmd } = createCommand({});
		const params = cmd.params(ctx, query as unknown as Query, undefined);

		await expect(cmd.do(params)).resolves.toBeUndefined();
		expect(parseContent).not.toHaveBeenCalled();
	});

	test("returns undefined when article is missing", async () => {
		const { cmd } = createCommand({}, { hasArticle: false });
		const params = cmd.params(
			ctx,
			{ catalogName: "info-digest", articlePath: "info-digest/missing.md", path: "./d.yaml" } as Query,
			undefined,
		);

		await expect(cmd.do(params)).resolves.toBeUndefined();
	});

	test("returns undefined when parsedContent is null", async () => {
		const { cmd } = createCommand({}, { parsedNull: true });
		const params = cmd.params(
			ctx,
			{ catalogName: "info-digest", articlePath: "info-digest/a.md", path: "./d.yaml" } as Query,
			undefined,
		);

		await expect(cmd.do(params)).resolves.toBeUndefined();
	});

	test("empty diagram YAML produces SilentError without calling Bugsnag logger via MainMiddleware", async () => {
		const { cmd } = createCommand({ "info-digest/empty.yaml": "" });
		const logError = jest.fn();
		const app = { conf: {}, logger: { logError } } as unknown as Application;

		let sentBody: unknown;
		const res = {
			statusCode: 0,
			headers: {},
			setHeader: jest.fn(),
			send: (body: unknown) => {
				sentBody = body;
			},
			end: jest.fn(),
		} as unknown as ApiResponse;

		const req = {
			headers: {},
			query: { catalogName: "info-digest", articlePath: "info-digest/a.md", path: "./empty.yaml" },
			body: undefined,
		} as unknown as ApiRequest;

		const middleware = new MainMiddleware(getDbDiagram.path).init({ app, commands: {} as CommandTree }).SetNext(
			new ApiMiddleware(async (apiReq, apiRes) => {
				const params = cmd.params(ctx, apiReq.query as Query, apiReq.body);
				const result = await cmd.do(params);
				if (result) await result.hashItem.getContent();
				apiRes.end();
			}),
		);

		await middleware.Process(req, res);

		expect(logError).not.toHaveBeenCalled();
		expect(res.statusCode).toBe(500);
		expect(sentBody).toMatchObject({ props: { errorCode: "silent" } });
	});

	test("renders valid diagram JSON and SVG when query omits optional tags/primary", async () => {
		const files = {
			"info-digest/diagram.yaml": "schema: ./schema.yaml\ntables:\n  orders:\n    position: 0,0\n",
			"info-digest/schema.yaml": "orders:\n  title: Orders\n  fields:\n    id:\n      sqlType: int\n",
		};
		const { cmd } = createCommand(files);

		const jsonParams = cmd.params(
			ctx,
			{ catalogName: "info-digest", articlePath: "info-digest/a.md", path: "./diagram.yaml" } as Query,
			undefined,
		);
		const jsonRes = await cmd.do(jsonParams);
		expect(jsonRes?.mime).toBe(MimeTypes.json);
		const parsed = JSON.parse(await jsonRes.hashItem.getContent());
		expect(parsed.tables).toHaveLength(1);
		expect(parsed.tables[0].table.code).toBe("orders");

		const svgParams = cmd.params(
			ctx,
			{
				catalogName: "info-digest",
				articlePath: "info-digest/a.md",
				path: "./diagram.yaml",
				draw: "true",
			} as Query,
			undefined,
		);
		const svgRes = await cmd.do(svgParams);
		expect(svgRes?.mime).toBe(MimeTypes.png);
		const svg = await svgRes.hashItem.getContent();
		expect(svg).toContain("<svg");
	});

	test("normalizes non-string tags and primary query params", async () => {
		const files = {
			"info-digest/diagram.yaml": "schema: ./schema.yaml\ntables:\n  orders:\n    position: 0,0\n",
			"info-digest/schema.yaml": "orders:\n  title: Orders\n  fields:\n    id:\n      sqlType: int\n",
		};
		const { cmd } = createCommand(files);

		const params = cmd.params(
			ctx,
			{
				catalogName: "info-digest",
				articlePath: "info-digest/a.md",
				path: "./diagram.yaml",
				draw: "true",
				tags: ["bad"] as unknown as string,
				primary: ["Orders"] as unknown as string,
			} as Query,
			undefined,
		);
		const res = await cmd.do(params);
		expect(res?.mime).toBe(MimeTypes.png);
		await expect(res.hashItem.getContent()).resolves.toContain("<svg");
	});
});
