/** @jest-environment node */
import "@core/utils/asyncUtils";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import type { WorkspaceConfig } from "@ext/workspace/WorkspaceConfig";
import saveSectionsCommand from "./saveSections";

const mockCalls: string[] = [];
const mockLayouts: unknown[][] = [];
let mockGesFailure: Error | undefined;
const mockLocalSave = jest.fn(async () => {
	mockCalls.push("local");
});

jest.mock("@ext/enterprise/EnterpriseApi", () => ({
	// biome-ignore lint/style/useNamingConvention: the marker jest needs to hand back an ES-module mock
	__esModule: true,
	default: jest.fn().mockImplementation(() => ({
		saveWorkspaceLayout: async (...args: unknown[]) => {
			mockCalls.push("layout");
			if (mockGesFailure) throw mockGesFailure;
			mockLayouts.push(args);
		},
	})),
}));
jest.mock("@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData", () => ({
	getEnterpriseSourceData: () => ({ token: "token" }),
}));

describe("enterprise/saveSections", () => {
	const brokenLinks = {
		type: "widget" as const,
		id: "links",
		widget: "html" as const,
		w: 1,
		h: 2,
		props: { html: '<iframe src="http://unsafe"></iframe>' },
	};

	const setup = (config: WorkspaceConfig) => {
		mockCalls.length = 0;
		mockLayouts.length = 0;
		mockGesFailure = undefined;
		mockLocalSave.mockReset().mockImplementation(async () => {
			mockCalls.push("local");
		});
		Reflect.set(saveSectionsCommand, "_commands", { workspace: { saveSections: { do: mockLocalSave } } });
		Reflect.set(saveSectionsCommand, "_app", {
			wm: {
				current: () => ({ path: () => "/ws" }),
				getWorkspaceConfig: () => ({ config: { inner: () => config } }),
				getWorkspaceAssets: () => ({ widgets: {} }),
			},
			rp: { getSourceDatas: () => [] },
		});
	};

	const gesConfig = (items: WorkspaceConfig["layout"]["items"]): WorkspaceConfig => ({
		name: "W",
		enterprise: { gesUrl: "https://ges.test" },
		layout: { items },
	});

	test("retains catalogs hidden from the current user in the submitted layout", async () => {
		setup(
			gesConfig([
				{ type: "catalog", name: "visible" },
				{ type: "catalog", name: "hidden" },
			]),
		);
		await saveSectionsCommand.do({
			ctx: {} as never,
			sections: [
				{
					id: "__uncategorized__",
					items: [{ type: "catalog", name: "visible" }],
				},
			],
		});
		expect(mockLayouts[0][1]).toEqual([
			{ type: "catalog", name: "visible" },
			{ type: "catalog", name: "hidden" },
		]);
	});

	test("exports Markdown and attachments before saving the layout locally", async () => {
		const id = "12345678-1234-1234-1234-123456789abc";
		setup(gesConfig([]));
		const app = Reflect.get(saveSectionsCommand, "_app");
		const setMarkdown = jest.fn();
		app.wm.getWorkspaceAssets = () => ({
			widgets: { getResource: async () => Buffer.from([0, 255]), setMarkdown },
		});
		app.parserContextFactory = {
			fromHomeWidget: async () => ({ formatter: { render: async () => "**Shared**" } }),
		};
		await saveSectionsCommand.do({
			ctx: {} as never,
			sections: [
				{
					id: "__uncategorized__",
					items: [
						{
							type: "widget",
							widget: "content",
							id,
							w: 2,
							h: 4,
							props: {
								document: {
									type: "doc",
									content: [{ type: "image", attrs: { src: `./${id}/file.png` } }],
								},
							},
						},
					],
				},
			],
		});
		expect(mockLayouts[0]).toEqual([
			"token",
			[{ type: "widget", widget: "content", id, w: 2, h: 4, props: {} }],
			[{ id, markdown: "**Shared**", resources: { "file.png": "AP8=" } }],
		]);
		expect(setMarkdown).not.toHaveBeenCalled();
		expect(mockCalls).toEqual(["layout", "local"]);
		expect(mockLocalSave).toHaveBeenCalledWith({ ctx: {}, sections: expect.any(Array), scope: "global" });
	});

	test("exports every text block without consulting a GES Cloud cache", async () => {
		const id = "12345678-1234-1234-1234-123456789abc";
		const hash = "1".repeat(64);
		const widget = {
			type: "widget" as const,
			widget: "content" as const,
			id,
			hash,
			w: 2,
			h: 4,
			props: { document: { type: "doc", content: [{ type: "paragraph" }] } },
		};
		setup(gesConfig([widget]));
		const app = Reflect.get(saveSectionsCommand, "_app");
		const getCloudContent = jest.fn().mockResolvedValue({ hash, resourceNames: [] });
		app.wm.getWorkspaceAssets = () => ({ widgets: { getCloudContent } });
		app.parserContextFactory = { fromHomeWidget: async () => ({ formatter: { render: async () => "Same" } }) };
		await saveSectionsCommand.do({ ctx: {} as never, sections: [{ id: "__uncategorized__", items: [widget] }] });
		expect(mockLayouts[0][2]).toEqual([{ id, markdown: "Same", resources: {} }]);
		expect(getCloudContent).not.toHaveBeenCalled();
	});

	test("sends nothing to GES when a widget is broken", async () => {
		setup(gesConfig([]));

		await expect(
			saveSectionsCommand.do({ ctx: {} as never, sections: [{ id: "__uncategorized__", items: [brokenLinks] }] }),
		).rejects.toBeInstanceOf(DefaultError);
		expect(mockCalls).toEqual([]);
	});
	test("does not save locally after GES rejects the layout", async () => {
		setup(gesConfig([]));
		mockGesFailure = new Error("GES failed");
		await expect(saveSectionsCommand.do({ ctx: {} as never, sections: [] })).rejects.toThrow("GES failed");
		expect(mockCalls).toEqual(["layout"]);
		expect(mockLocalSave).not.toHaveBeenCalled();
	});
	test("reports a local failure after GES saved successfully", async () => {
		setup(gesConfig([]));
		mockLocalSave.mockRejectedValueOnce(new Error("local failed"));
		await expect(saveSectionsCommand.do({ ctx: {} as never, sections: [] })).rejects.toThrow("local failed");
		expect(mockCalls).toEqual(["layout"]);
		expect(mockLocalSave).toHaveBeenCalledTimes(1);
	});
});
