/** @jest-environment node */
import type Application from "@app/types/Application";
import type { WorkspaceConfig, WorkspaceLayout } from "@ext/workspace/WorkspaceConfig";
import { applyCloudWorkspace } from "./applyCloudWorkspace";

const id = "01234567-89ab-cdef-0123-456789abcdef";
const layout: WorkspaceLayout = { items: [{ type: "widget", id, widget: "content", w: 2, h: 4, props: {} }] };

type Config = Pick<WorkspaceConfig, "name" | "layout" | "enterpriseCloud"> & { sections?: unknown };

const setup = (previous: WorkspaceLayout = layout) => {
	// WorkspaceManager reads a missing `sections` as null; GES Cloud never sends it.
	let current: Config = { name: "Cloud", layout: previous, sections: null };
	const config = {
		inner: () => current,
		set: jest.fn((key: keyof Config, value: unknown) => {
			current = { ...current, [key]: value };
		}),
		save: jest.fn().mockResolvedValue(undefined),
	};
	const assets = {
		sync: jest.fn().mockResolvedValue(undefined),
		getMarkdown: jest.fn().mockResolvedValue("markdown"),
		getResource: jest.fn().mockResolvedValue(Buffer.from("image")),
	};
	const app = { wm: { getWorkspaceConfig: () => ({ config }), getWorkspaceAssets: () => ({ widgets: assets }) } };
	return {
		assets,
		config,
		apply: (remote: { layout?: WorkspaceLayout; widgetStorageConfigured?: boolean }) =>
			applyCloudWorkspace(app as unknown as Pick<Application, "wm">, "/cloud", remote),
	};
};

describe("applyCloudWorkspace", () => {
	it("updates storage availability even if the layout did not change", async () => {
		const { config, apply } = setup();
		config.set("enterpriseCloud", { url: "https://cloud.test", widgetStorageConfigured: false });
		await expect(apply({ layout, widgetStorageConfigured: true })).resolves.toBe(true);
		expect(config.inner().enterpriseCloud).toEqual({ url: "https://cloud.test", widgetStorageConfigured: true });
		expect(config.save).toHaveBeenCalledTimes(1);
	});
	it("reports no change and leaves the configuration and sections untouched for identical content", async () => {
		const { assets, config, apply } = setup();
		await expect(apply({ layout })).resolves.toBe(false);
		expect(assets.sync).not.toHaveBeenCalled();
		expect(config.save).not.toHaveBeenCalled();
		expect(config.inner().sections).toBeNull();
	});
	it("removes the files of widgets that left the layout and saves the new layout", async () => {
		const { assets, config, apply } = setup();
		await expect(apply({ layout: { items: [] } })).resolves.toBe(true);
		expect(assets.sync).toHaveBeenCalledWith([], [id], []);
		expect(config.set).toHaveBeenCalledWith("layout", { items: [] });
		expect(config.save).toHaveBeenCalled();
	});
	it("keeps files still referenced by the personal layout", async () => {
		const { assets, apply } = setup();
		await apply({ layout: { items: [], personal: layout } });
		expect(assets.sync).not.toHaveBeenCalled();
	});
	it("detects a new content version without reading its files", async () => {
		const { assets, config, apply } = setup();
		const remote = { items: [{ ...layout.items[0], hash: "new-version" }] } as WorkspaceLayout;
		await expect(apply({ layout: remote })).resolves.toBe(true);
		expect(assets.getMarkdown).not.toHaveBeenCalled();
		expect(assets.getResource).not.toHaveBeenCalled();
		expect(config.inner().layout).toEqual(remote);
	});
});
