/** @jest-environment node */

import type FileProvider from "@core/FileProvider/model/FileProvider";
import { XxHash } from "@core/Hash/Hasher";
import { WidgetsAsset } from "@ext/workspace/assets/WidgetsAsset";
import type { WorkspaceConfig } from "@ext/workspace/WorkspaceConfig";
import type { ConfigStorage } from "../../../services/core/Logic/EnterpriseConfig/Storage/ConfigStorage";
import { WorkspaceWidgetStorage } from "../../../services/core/Logic/EnterpriseConfig/WorkspaceWidgetStorage";
import { XxHash as ServerHash } from "../../../services/core/Logic/utils/Hasher";
import GetClientWorkspace from "../../../services/target/enterprise/src/enterprise/services/config/GetWorkspaceConfig";
import { EnterpriseWorkspace } from "./EnterpriseWorkspace";

const id = "12345678-1234-1234-1234-123456789abc";
const personalId = "22345678-1234-1234-1234-123456789abc";
const item = (id: string) => ({ type: "widget" as const, widget: "content" as const, id, w: 2, h: 4, props: {} });
const client = () => {
	const files = new Map<string, Buffer>();
	const fp = {
		exists: async (p) => files.has(p.value) || [...files.keys()].some((key) => key.startsWith(`${p.value}/`)),
		read: async (p) => files.get(p.value).toString(),
		readAsBinary: async (p) => files.get(p.value),
		write: async (p, data) => {
			files.set(p.value, Buffer.from(data));
		},
		readdir: async (p) => [
			...new Set(
				[...files.keys()]
					.filter((key) => key.startsWith(`${p.value}/`))
					.map((key) => key.slice(p.value.length + 1).split("/")[0]),
			),
		],
		delete: async (p) => {
			for (const key of files.keys()) if (key === p.value || key.startsWith(`${p.value}/`)) files.delete(key);
		},
		createRootPathIfNeed: async () => {},
	} as FileProvider;
	const widgets = new WidgetsAsset(fp);
	const values: WorkspaceConfig = {
		name: "Workspace",
		enterprise: { gesUrl: "https://ges.example" },
		layout: { items: [], personal: { items: [item(personalId)] } },
	};
	const workspace = Object.create(EnterpriseWorkspace.prototype) as EnterpriseWorkspace;
	Reflect.set(workspace, "_searchSynonyms", []);
	Reflect.set(workspace, "_config", {
		inner: () => values,
		get: (key) => values[key],
		set: (key, value) => {
			values[key] = value;
		},
		delete: (key) => {
			delete values[key];
		},
		save: jest.fn(),
	});
	const templates = { list: async () => [], getContent: async () => null, add: jest.fn(), delete: jest.fn() };
	Reflect.set(workspace, "_assets", {
		widgets,
		style: { getContent: async () => null, delete: jest.fn(), setContent: jest.fn() },
		logo: { getAll: async () => ({ light: null, dark: null }), delete: jest.fn(), set: jest.fn() },
		wordTemplates: templates,
		pdfTemplates: templates,
		plugins: { getAll: async () => ({ plugins: [] }), sync: jest.fn() },
	});
	Reflect.set(workspace, "_events", { emit: jest.fn() });
	return { workspace, widgets, values };
};
beforeAll(async () => {
	await XxHash.init();
	await ServerHash.init();
});
afterEach(() => jest.restoreAllMocks());

test("two clients receive server files, detect text and binary changes, keep files of an unsaved edit and preserve personal files on removal", async () => {
	const files = new Map<string, Buffer>();
	const storage = {
		readFile: async (p: string, encoding: "utf-8" | "base64" = "utf-8") =>
			files.has(p) ? files.get(p).toString(encoding) : null,
		writeFile: async (p, data) => {
			files.set(p, Buffer.from(data));
		},
		delete: async (p) => {
			files.delete(p);
		},
		listFiles: async (directory: string) => [...files.keys()].filter((p) => p.startsWith(`${directory}/`)),
	} as unknown as ConfigStorage;
	const serverWidgets = new WorkspaceWidgetStorage(storage);
	const server = {
		name: "Workspace",
		layout: { items: [item(id)] },
		style: {},
		modules: {},
		git: {},
		plugins: [],
		wordTemplates: [],
		pdfTemplates: [],
	};
	const service = new GetClientWorkspace(
		{
			getWorkspace: async () => server,
			getErrorCheck: async () => ({ title: "error" }),
			getSynonyms: async () => ({ groups: [] }),
			getWorkspaceWidgets: async (items) => serverWidgets.read(items),
		} as never,
		{ repository: async () => undefined },
	);
	const statuses: number[] = [];
	jest.spyOn(global, "fetch").mockImplementation(async (input) => {
		let response: Response;
		await service.execute(
			{ query: { hash: new URL(String(input)).searchParams.get("hash") } } as never,
			{
				setHeader: () => {},
				json: (data) => {
					statuses.push(200);
					response = new Response(JSON.stringify(data), { status: 200 });
				},
				sendStatus: (status) => {
					statuses.push(status);
					response = new Response(null, { status });
				},
			} as never,
		);
		return response;
	});
	const author = {} as never;
	await serverWidgets.save(
		server.layout.items,
		[{ id, markdown: "First", resources: { "file.bin": "AP8=" } }],
		author,
	);
	const first = client();
	const second = client();
	await first.widgets.setMarkdown(personalId, "Personal");
	await first.workspace.config(true);
	jest.spyOn(second.widgets, "sync").mockRejectedValueOnce(new Error("disk full"));
	await second.workspace.config(true);
	expect(second.values.layout.items).toEqual([]);
	expect(second.values.enterprise.widgetsHash).toBeUndefined();
	await second.workspace.config(true);
	expect(await first.widgets.getMarkdown(id)).toBe("First");
	expect(await second.widgets.getResource(id, "file.bin")).toEqual(Buffer.from([0, 255]));
	await first.workspace.config(true);
	expect(statuses.at(-1)).toBe(304);
	await first.widgets.setResource(id, "unsaved.png", Buffer.from([9]));
	await first.workspace.config(true);
	expect(statuses.at(-1)).toBe(304);
	await serverWidgets.save(
		server.layout.items,
		[{ id, markdown: "Second", resources: { "file.bin": "AQI=" } }],
		author,
	);
	await second.workspace.config(true);
	expect(await second.widgets.getMarkdown(id)).toBe("Second");
	expect(await second.widgets.getResource(id, "file.bin")).toEqual(Buffer.from([1, 2]));
	await first.workspace.config(true);
	expect(await first.widgets.getMarkdown(id)).toBe("Second");
	expect(await first.widgets.getResource(id, "unsaved.png")).toEqual(Buffer.from([9]));
	await serverWidgets.save(
		server.layout.items,
		[{ id, markdown: "Second", resources: { "file.bin": "AgM=" } }],
		author,
	);
	await second.workspace.config(true);
	expect(await second.widgets.getResource(id, "file.bin")).toEqual(Buffer.from([2, 3]));
	server.layout.items = [];
	await serverWidgets.save([], [], author);
	await first.workspace.config(true);
	expect(await first.widgets.getMarkdown(id)).toBeNull();
	expect(await first.widgets.getMarkdown(personalId)).toBe("Personal");
	expect(first.values.layout.personal.items).toEqual([item(personalId)]);
});
