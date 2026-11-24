/** @jest-environment node */
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import { GesError } from "@ext/enterprise/errors/GesError";
import loadWidget from "./loadWidget";

const mockGetContent = jest.fn();
const mockRead = jest.fn().mockResolvedValue({ type: "doc", content: [] });
jest.mock("@ext/enterprise-cloud/GesCloudApi", () => ({
	GesCloudApi: jest.fn().mockImplementation(() => ({ getWidgetContent: mockGetContent })),
}));
jest.mock("@ext/workspace/widgets/HomeWidgetDocuments", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module marker
	__esModule: true,
	default: jest.fn().mockImplementation(() => ({ read: mockRead })),
}));

const id = "01234567-89ab-cdef-0123-456789abcdef";
const widget = { type: "widget", widget: "content", id, hash: "version", w: 2, h: 4, props: {} };
const setup = () => {
	const config = { enterpriseCloud: { url: "https://cloud.example.com" }, layout: { items: [widget] } };
	const assets = {
		getCloudContent: jest.fn().mockResolvedValue(null),
		setCloudContent: jest.fn(),
		getMarkdown: jest.fn().mockResolvedValue("text"),
		setMarkdown: jest.fn(),
		resourceNames: jest.fn().mockResolvedValue(["old.png"]),
		deleteResources: jest.fn(),
	};
	const app = {
		wm: {
			getWorkspaceConfig: () => ({ config: { inner: () => config } }),
			getWorkspaceAssets: () => ({ widgets: assets }),
		},
	};
	Reflect.set(loadWidget, "_app", app as unknown as Application);
	return {
		config,
		assets,
		load: () =>
			loadWidget.do({ ctx: { contentLanguage: "en" } as unknown as Context, path: "cloud", id, hash: "version" }),
	};
};

beforeEach(() => {
	jest.clearAllMocks();
	mockGetContent.mockResolvedValue({
		id,
		hash: "version",
		type: "content",
		markdown: "text",
		resources: {},
		resourceNames: ["new.png"],
	});
});

it("stores a version only after writing Markdown and loads attachments separately", async () => {
	const { load, assets } = setup();
	expect(await load()).toMatchObject({ hash: "version", props: { document: { type: "doc" } } });
	expect(assets.setMarkdown).toHaveBeenCalledWith(id, "text");
	expect(assets.setCloudContent).toHaveBeenCalledWith(id, { hash: "version", resourceNames: ["new.png"] });
	expect(assets.setCloudContent.mock.invocationCallOrder[0]).toBeGreaterThan(
		assets.setMarkdown.mock.invocationCallOrder[0],
	);
});

it("uses the local document when its version matches", async () => {
	const { load, assets } = setup();
	assets.getCloudContent.mockResolvedValue({ hash: "version", resourceNames: [] });
	await load();
	expect(mockGetContent).not.toHaveBeenCalled();
});

it("reloads a missing local document despite a matching cached version", async () => {
	const { load, assets } = setup();
	assets.getCloudContent.mockResolvedValue({ hash: "version", resourceNames: [] });
	assets.getMarkdown.mockResolvedValue(null);
	await load();
	expect(mockGetContent).toHaveBeenCalledTimes(1);
});

it("does not commit a version after a disk failure", async () => {
	const { load, assets } = setup();
	assets.setMarkdown.mockRejectedValue(new Error("disk full"));
	await expect(load()).rejects.toThrow("disk full");
	expect(assets.setCloudContent).not.toHaveBeenCalled();
});

it("does not replace files if the layout changes during the request", async () => {
	const { load, assets, config } = setup();
	mockGetContent.mockImplementationOnce(async () => {
		config.layout.items = [];
		return { id, hash: "version", type: "content", markdown: "stale", resourceNames: [] };
	});
	expect(await load()).toBeNull();
	expect(assets.setMarkdown).not.toHaveBeenCalled();
});

it("reports an expected storage failure without throwing a command error", async () => {
	const { load, assets } = setup();
	mockGetContent.mockRejectedValueOnce(new GesError("widget-storage-unavailable"));
	expect(await load()).toBeNull();
	expect(assets.setMarkdown).not.toHaveBeenCalled();
});
