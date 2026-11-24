/** @jest-environment node */
import saveSections from "@app/commands/enterpriseCloud/saveSections";
import { UNCATEGORIZED_ID } from "@components/HomePage/utils/homeLayoutTypes";
import type Context from "@core/Context/Context";
import { GesError } from "@ext/enterprise/errors/GesError";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import t from "@ext/localization/locale/translate";

const mockSaveWorkspaceLayout = jest.fn();
const mockGetWidgetResource = jest.fn();

// Widget export uses the supplied parser context; no plugin runtime is needed here.
jest.mock("@plugins/store", () => ({ getPluginParseSignature: () => "test" }));
// These tests invoke command bodies directly; HTTP middleware is covered separately.
jest.mock("@core/Api/middleware/MainMiddleware", () => ({
	MainMiddleware: class {
		forCommand() {}
	},
}));
jest.mock("@core/Api/middleware/CatalogReadMiddleware", () => ({
	CatalogReadMiddleware: class {
		forCommand() {}
	},
}));
jest.mock("@core/Api/middleware/DesktopModeMiddleware", () => ({
	DesktopModeMiddleware: class {
		forCommand() {}
	},
}));
jest.mock("@ext/enterprise-cloud/GesCloudApi", () => ({
	GesCloudApi: jest.fn().mockImplementation(() => ({
		saveWorkspaceLayout: mockSaveWorkspaceLayout,
		getWidgetResource: mockGetWidgetResource,
	})),
}));

const sections = [{ id: UNCATEGORIZED_ID, items: [{ type: "catalog" as const, name: "visible" }] }];
const ctx = {} as Context;

const setup = (workspaceConfig: object) => {
	const saveLocalSections = jest.fn();
	const config = { inner: () => workspaceConfig };
	// biome-ignore lint/style/useNamingConvention: Command keeps its app and commands in private _app/_commands fields
	const command = saveSections as unknown as { _app: unknown; _commands: unknown };
	command._app = {
		wm: {
			current: () => ({ path: () => "/mnt/cloud" }),
			getWorkspaceConfig: () => ({ config }),
			getWorkspaceAssets: () => ({ widgets: {} }),
		},
		conf: { isReadOnly: false },
	};
	command._commands = { workspace: { saveSections: { do: saveLocalSections } } };
	return { saveLocalSections };
};

const cloudConfig = {
	name: "Cloud",
	enterpriseCloud: { url: "https://org01.cloud.test" },
	layout: {
		items: [
			{ type: "catalog", name: "visible" },
			{ type: "catalog", name: "hidden" },
		],
	},
};

describe("enterpriseCloud/saveSections", () => {
	beforeEach(() => {
		mockSaveWorkspaceLayout.mockReset();
		mockSaveWorkspaceLayout.mockResolvedValue({});
		mockGetWidgetResource.mockReset();
	});
	it("rejects malformed sections before any Cloud or local write", async () => {
		const { saveLocalSections } = setup(cloudConfig);
		await expect(saveSections.do({ ctx, scope: "global", sections: null })).rejects.toThrow("Invalid home layout");
		expect(mockSaveWorkspaceLayout).not.toHaveBeenCalled();
		expect(saveLocalSections).not.toHaveBeenCalled();
	});

	it("sends the merged layout to GES Cloud before saving it locally", async () => {
		const { saveLocalSections } = setup(cloudConfig);

		await saveSections.do({ ctx, sections, scope: "global" });

		expect(mockSaveWorkspaceLayout).toHaveBeenCalledWith(
			"global",
			[
				{ type: "catalog", name: "visible" },
				{ type: "catalog", name: "hidden" },
			],
			[],
		);
		expect(saveLocalSections).toHaveBeenCalledWith({ ctx, sections, scope: "global" });
		expect(mockSaveWorkspaceLayout.mock.invocationCallOrder[0]).toBeLessThan(
			saveLocalSections.mock.invocationCallOrder[0],
		);
	});

	it("keeps the local layout untouched when GES Cloud rejects the save", async () => {
		const { saveLocalSections } = setup(cloudConfig);
		mockSaveWorkspaceLayout.mockRejectedValue(new Error("forbidden"));

		await expect(saveSections.do({ ctx, sections, scope: "personal" })).rejects.toThrow("forbidden");

		expect(saveLocalSections).not.toHaveBeenCalled();
	});

	it("refuses to save for a workspace that is not a GES Cloud one", async () => {
		const { saveLocalSections } = setup({ name: "Local" });

		await expect(saveSections.do({ ctx, sections, scope: "global" })).rejects.toThrow();

		expect(mockSaveWorkspaceLayout).not.toHaveBeenCalled();
		expect(saveLocalSections).not.toHaveBeenCalled();
	});

	it.each(["global", "personal"] as const)("explains a stale %s layout without saving locally", async (scope) => {
		const { saveLocalSections } = setup(cloudConfig);
		const draft = structuredClone(sections);
		mockSaveWorkspaceLayout.mockRejectedValueOnce(new GesError("workspace-layout-changed"));
		const error = await saveSections.do({ ctx, sections, scope }).catch((error) => error);
		expect(error).toBeInstanceOf(DefaultError);
		expect(error.message).toBe(t(`workspace-layout-changed.${scope}`));
		expect(error.title).toBe(t("workspace-layout-changed.title"));
		expect(error.props.errorCode).toBe("workspace-layout-changed");
		expect(error.props.showCause).toBe(false);
		expect(error.isWarning).toBe(true);
		expect(error.props.logCause).toBe(false);
		expect(saveLocalSections).not.toHaveBeenCalled();
		expect(sections).toEqual(draft);
	});

	it("uploads the exported text documents before saving locally", async () => {
		const { saveLocalSections } = setup(cloudConfig);
		const app = Reflect.get(saveSections, "_app");
		app.wm.getWorkspaceAssets = () => ({ widgets: { getResource: async () => Buffer.from([0, 255]) } });
		app.parserContextFactory = { fromHomeWidget: async () => ({ formatter: { render: async () => "**Text**" } }) };
		const id = "12345678-1234-1234-1234-123456789abc";
		await saveSections.do({
			ctx,
			scope: "global",
			sections: [
				{
					id: UNCATEGORIZED_ID,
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
		expect(mockSaveWorkspaceLayout).toHaveBeenCalledWith("global", expect.any(Array), [
			{ type: "content", id, markdown: "**Text**", resources: { "file.png": "AP8=" } },
		]);
		expect(mockSaveWorkspaceLayout.mock.invocationCallOrder[0]).toBeLessThan(
			saveLocalSections.mock.invocationCallOrder[0],
		);
	});

	it("keeps edits local and exposes an expected storage failure as a warning", async () => {
		const { saveLocalSections } = setup(cloudConfig);
		mockSaveWorkspaceLayout.mockRejectedValueOnce(new GesError("widget-storage-unavailable"));
		const error = await saveSections.do({ ctx, sections, scope: "global" }).catch((error) => error);
		expect(error).toBeInstanceOf(DefaultError);
		expect(error.isWarning).toBe(true);
		expect(error.props.logCause).toBe(false);
		expect(error.props.errorCode).toBe("default");
		expect(saveLocalSections).not.toHaveBeenCalled();
	});

	it("stores the new content versions and caches what it uploaded, so the next save reads them", async () => {
		const textId = "12345678-1234-1234-1234-123456789abc";
		const htmlId = "22345678-1234-1234-1234-123456789abc";
		const keptId = "32345678-1234-1234-1234-123456789abc";
		const [oldVersion, textVersion, htmlVersion] = ["1", "2", "3"].map((digit) => digit.repeat(64));
		const text = {
			type: "widget" as const,
			widget: "content" as const,
			id: textId,
			hash: oldVersion,
			w: 2,
			h: 4,
			props: { document: { type: "doc", content: [{ type: "image", attrs: { src: `./${textId}/file.png` } }] } },
		};
		const html = {
			type: "widget" as const,
			widget: "html" as const,
			id: htmlId,
			w: 2,
			h: 2,
			props: { html: "<p>new</p>" },
		};
		const kept = { ...html, id: keptId, hash: oldVersion, props: {} };
		const { saveLocalSections } = setup({ ...cloudConfig, layout: { items: [text, kept] } });
		const assets = {
			getCloudContent: jest.fn().mockResolvedValue(null),
			getResource: async () => Buffer.from([0, 255]),
			setCloudContent: jest.fn(),
			setCloudResource: jest.fn(),
		};
		const app = Reflect.get(saveSections, "_app");
		app.wm.getWorkspaceAssets = () => ({ widgets: assets });
		app.parserContextFactory = { fromHomeWidget: async () => ({ formatter: { render: async () => "text" } }) };
		mockSaveWorkspaceLayout.mockResolvedValue({
			[textId]: textVersion,
			[htmlId]: htmlVersion,
			[keptId]: oldVersion,
		});

		await saveSections.do({
			ctx,
			scope: "global",
			sections: [{ id: UNCATEGORIZED_ID, items: [text, html, kept] }],
		});

		expect(mockSaveWorkspaceLayout).toHaveBeenCalledWith("global", expect.any(Array), [
			{ type: "content", id: textId, markdown: "text", resources: { "file.png": "AP8=" } },
			{ type: "html", id: htmlId, html: "<p>new</p>" },
		]);
		expect(saveLocalSections).toHaveBeenCalledWith({
			ctx,
			scope: "global",
			sections: [
				{
					id: UNCATEGORIZED_ID,
					items: [
						{ ...text, hash: textVersion },
						{ ...html, hash: htmlVersion },
						{ ...kept, hash: oldVersion },
					],
				},
			],
		});
		expect(assets.setCloudContent).toHaveBeenCalledTimes(2);
		expect(assets.setCloudContent).toHaveBeenCalledWith(textId, { hash: textVersion, resourceNames: ["file.png"] });
		expect(assets.setCloudResource).toHaveBeenCalledWith(textId, textVersion, "file.png", Buffer.from([0, 255]));
		expect(assets.setCloudContent).toHaveBeenCalledWith(htmlId, {
			hash: htmlVersion,
			html: "<p>new</p>",
			resourceNames: [],
		});
	});

	describe("widgets unchanged since their cached version", () => {
		const textId = "12345678-1234-1234-1234-123456789abc";
		const htmlId = "22345678-1234-1234-1234-123456789abc";
		const editedHtmlId = "32345678-1234-1234-1234-123456789abc";
		const [cachedVersion, answeredVersion] = ["1", "2"].map((digit) => digit.repeat(64));
		const text = {
			type: "widget" as const,
			widget: "content" as const,
			id: textId,
			hash: cachedVersion,
			w: 2,
			h: 4,
			props: {
				document: {
					type: "doc",
					content: [
						{ type: "image", attrs: { src: `./${textId}/cloud.png` } },
						{ type: "image", attrs: { src: `./${textId}/local.png` } },
					],
				},
			},
		};
		const html = (id: string, markup: string) => ({
			type: "widget" as const,
			widget: "html" as const,
			id,
			hash: cachedVersion,
			w: 2,
			h: 2,
			props: { html: markup },
		});
		const items = [text, html(htmlId, "<p>same</p>"), html(editedHtmlId, "<p>edited</p>")];
		const run = async (storedMarkdown: string) => {
			const { saveLocalSections } = setup({ ...cloudConfig, layout: { items } });
			const assets = {
				getCloudContent: jest.fn(async (id: string) =>
					id === textId
						? { hash: cachedVersion, resourceNames: ["cloud.png", "local.png"] }
						: { hash: cachedVersion, html: "<p>same</p>", resourceNames: [] },
				),
				getMarkdown: jest.fn().mockResolvedValue(storedMarkdown),
				getLocalResource: jest.fn().mockResolvedValue(null),
				getResource: jest.fn(async (_id: string, name: string) =>
					name === "local.png" ? Buffer.from("local") : null,
				),
				setCloudContent: jest.fn(),
				setCloudResource: jest.fn(),
			};
			const app = Reflect.get(saveSections, "_app");
			app.wm.getWorkspaceAssets = () => ({ widgets: assets });
			app.parserContextFactory = { fromHomeWidget: async () => ({ formatter: { render: async () => "text" } }) };
			mockGetWidgetResource.mockResolvedValue(Buffer.from("cloud"));
			mockSaveWorkspaceLayout.mockResolvedValue({
				[textId]: answeredVersion,
				[htmlId]: answeredVersion,
				[editedHtmlId]: answeredVersion,
			});
			await saveSections.do({ ctx, scope: "global", sections: [{ id: UNCATEGORIZED_ID, items }] });
			return { assets, saveLocalSections };
		};

		it("sends no content for them and never downloads their attachments", async () => {
			const { assets, saveLocalSections } = await run("text");

			expect(mockSaveWorkspaceLayout).toHaveBeenCalledWith("global", expect.any(Array), [
				{ type: "html", id: editedHtmlId, html: "<p>edited</p>" },
			]);
			expect(mockGetWidgetResource).not.toHaveBeenCalled();
			expect(assets.getResource).not.toHaveBeenCalled();
			// GES Cloud may answer a newer version stored by another editor; the page then loads it.
			expect(saveLocalSections).toHaveBeenCalledWith({
				ctx,
				scope: "global",
				sections: [{ id: UNCATEGORIZED_ID, items: items.map((item) => ({ ...item, hash: answeredVersion })) }],
			});
			expect(assets.setCloudContent).toHaveBeenCalledTimes(1);
			expect(assets.setCloudContent).toHaveBeenCalledWith(editedHtmlId, {
				hash: answeredVersion,
				html: "<p>edited</p>",
				resourceNames: [],
			});
			expect(assets.setCloudResource).not.toHaveBeenCalled();
		});

		it("downloads only the missing attachments of an edited block and caches all of them", async () => {
			const { assets } = await run("old text");

			expect(mockGetWidgetResource).toHaveBeenCalledTimes(1);
			expect(mockGetWidgetResource).toHaveBeenCalledWith(textId, cachedVersion, "cloud.png");
			expect(mockSaveWorkspaceLayout).toHaveBeenCalledWith("global", expect.any(Array), [
				{
					type: "content",
					id: textId,
					markdown: "text",
					resources: {
						"cloud.png": Buffer.from("cloud").toString("base64"),
						"local.png": Buffer.from("local").toString("base64"),
					},
				},
				{ type: "html", id: editedHtmlId, html: "<p>edited</p>" },
			]);
			expect(assets.setCloudContent).toHaveBeenCalledWith(textId, {
				hash: answeredVersion,
				resourceNames: ["cloud.png", "local.png"],
			});
			expect(assets.setCloudResource).toHaveBeenCalledWith(
				textId,
				answeredVersion,
				"cloud.png",
				Buffer.from("cloud"),
			);
			expect(assets.setCloudResource).toHaveBeenCalledWith(
				textId,
				answeredVersion,
				"local.png",
				Buffer.from("local"),
			);
		});
	});
});
