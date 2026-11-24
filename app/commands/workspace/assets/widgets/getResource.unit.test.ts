/** @jest-environment node */
import { GesError } from "@ext/enterprise/errors/GesError";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import getResource from "./getResource";

const mockGetResource = jest.fn();
jest.mock("@ext/enterprise-cloud/GesCloudApi", () => ({
	GesCloudApi: jest.fn().mockImplementation(() => ({ getWidgetResource: mockGetResource })),
}));
const id = "01234567-89ab-cdef-0123-456789abcdef";
const setup = () => {
	const config = {
		enterpriseCloud: { url: "https://cloud.example.com" },
		layout: { items: [{ type: "widget", widget: "content", id, hash: "version", props: {}, w: 2, h: 4 }] },
	};
	const widgets = {
		getResource: jest.fn().mockResolvedValue(null),
		getCloudContent: jest.fn().mockResolvedValue({ hash: "version" }),
		setCloudResource: jest.fn(),
	};
	Reflect.set(getResource, "_app", {
		wm: {
			getWorkspaceAssets: () => ({ widgets }),
			getWorkspaceConfig: () => ({ config: { inner: () => config } }),
		},
	});
	return { config, widgets, load: () => getResource.do({ workspacePath: "cloud", id, name: "image.png" }) };
};
beforeEach(() => {
	jest.clearAllMocks();
	mockGetResource.mockResolvedValue(Buffer.from("image"));
});

it("loads and caches only the requested attachment under its version", async () => {
	const { load, widgets } = setup();
	expect(await load()).toEqual(Buffer.from("image"));
	expect(mockGetResource).toHaveBeenCalledWith(id, "version", "image.png", undefined);
	expect(widgets.setCloudResource).toHaveBeenCalledWith(id, "version", "image.png", Buffer.from("image"));
});

it("uses local attachment bytes without another server request", async () => {
	const { load, widgets } = setup();
	widgets.getResource.mockResolvedValue(Buffer.from("local"));
	expect(await load()).toEqual(Buffer.from("local"));
	expect(mockGetResource).not.toHaveBeenCalled();
});

it("does not cache a late response after the widget version changes", async () => {
	const { load, widgets } = setup();
	mockGetResource.mockImplementationOnce(async () => {
		widgets.getCloudContent.mockResolvedValue({ hash: "new-version" });
		return Buffer.from("old");
	});
	await load();
	expect(widgets.setCloudResource).not.toHaveBeenCalled();
});

it("keeps the missing-file behavior of ordinary workspaces", async () => {
	const { load, config } = setup();
	config.enterpriseCloud = undefined;
	expect(await load()).toEqual(Buffer.alloc(0));
	expect(mockGetResource).not.toHaveBeenCalled();
});

it("reports expected resource failures without an unexpected command error", async () => {
	const { load } = setup();
	mockGetResource.mockRejectedValueOnce(new GesError("widget-storage-unavailable"));
	const error = await load().catch((error) => error);
	expect(error).toBeInstanceOf(DefaultError);
	expect(error.isWarning).toBe(true);
	expect(error.props.logCause).toBe(false);
});
