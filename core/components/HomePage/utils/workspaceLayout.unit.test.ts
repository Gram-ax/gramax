/**
 * @jest-environment node
 */
import { type WorkspaceConfig, WorkspaceView } from "@ext/workspace/WorkspaceConfig";
import { renameCatalogInWorkspaceLayout, resolveWorkspaceLayout, withWorkspaceLayoutItems } from "./workspaceLayout";

describe("resolveWorkspaceLayout", () => {
	test("prefers the canonical layout over legacy fields", () => {
		const layout = { items: [{ type: "catalog" as const, name: "canonical" }] };
		expect(
			resolveWorkspaceLayout({
				name: "workspace",
				layout,
				sections: { legacy: { title: "Legacy", catalogs: ["legacy"] } },
			}),
		).toBe(layout);
	});

	test("converts legacy root folders and sections to an ordered tree", () => {
		expect(
			resolveWorkspaceLayout({
				name: "workspace",
				sections: {
					folder: { title: "Folder", catalogs: ["nested"] },
					docs: { title: "Docs", view: WorkspaceView.section, catalogs: ["guide", "api"] },
				},
			}),
		).toEqual({
			items: [
				{
					type: "section",
					id: "docs",
					title: "Docs",
					view: WorkspaceView.section,
					items: [
						{ type: "catalog", name: "guide" },
						{ type: "catalog", name: "api" },
					],
				},
				{
					type: "section",
					id: "folder",
					title: "Folder",
					items: [{ type: "catalog", name: "nested" }],
				},
			],
		});
	});

	test("converts a complete personal legacy override", () => {
		const layout = resolveWorkspaceLayout({
			name: "workspace",
			sections: { docs: { title: "Docs", catalogs: ["global"] } },
			personalSections: { docs: { title: "Docs", catalogs: ["personal"] } },
		});

		expect(layout.personal?.items[0]).toMatchObject({
			type: "section",
			items: [{ type: "catalog", name: "personal" }],
		});
	});

	test("preserves nested legacy sections and their metadata", () => {
		expect(
			resolveWorkspaceLayout({
				name: "workspace",
				sections: {
					products: {
						title: "Products",
						icon: "box",
						description: "Product documentation",
						sections: {
							platform: {
								title: "Platform",
								view: WorkspaceView.folder,
								catalogs: ["api", "sdk"],
							},
						},
					},
				},
			}),
		).toEqual({
			items: [
				{
					type: "section",
					id: "products",
					title: "Products",
					icon: "box",
					description: "Product documentation",
					items: [
						{
							type: "section",
							id: "platform",
							title: "Platform",
							view: WorkspaceView.folder,
							items: [
								{ type: "catalog", name: "api" },
								{ type: "catalog", name: "sdk" },
							],
						},
					],
				},
			],
		});
	});
});

describe("withWorkspaceLayoutItems", () => {
	test("migrates legacy fields on a global save and preserves personal items", () => {
		const next = withWorkspaceLayoutItems(
			{
				name: "workspace",
				sections: { old: { title: "Old", catalogs: ["old"] } },
				personalSections: { mine: { title: "Mine", catalogs: ["mine"] } },
			},
			[{ type: "catalog", name: "new" }],
			"global",
		);

		expect(next.layout?.items).toEqual([{ type: "catalog", name: "new" }]);
		expect(next.layout?.personal?.items).toEqual([
			{ type: "section", id: "mine", title: "Mine", items: [{ type: "catalog", name: "mine" }] },
		]);
		expect(next).not.toHaveProperty("sections");
		expect(next).not.toHaveProperty("personalSections");
	});

	test("a personal save preserves global items", () => {
		const global = [{ type: "catalog" as const, name: "global" }];
		const next = withWorkspaceLayoutItems(
			{ name: "workspace", layout: { items: global } },
			[{ type: "catalog", name: "personal" }],
			"personal",
		);
		expect(next.layout).toEqual({
			items: global,
			personal: { items: [{ type: "catalog", name: "personal" }] },
		});
	});

	test("a personal save migrates both legacy views to the canonical layout", () => {
		const next = withWorkspaceLayoutItems(
			{
				name: "workspace",
				sections: { shared: { title: "Shared", catalogs: ["shared"] } },
				personalSections: { old: { title: "Old personal", catalogs: ["old"] } },
			},
			[{ type: "catalog", name: "new-personal" }],
			"personal",
		);

		expect(next.layout).toEqual({
			items: [{ type: "section", id: "shared", title: "Shared", items: [{ type: "catalog", name: "shared" }] }],
			personal: { items: [{ type: "catalog", name: "new-personal" }] },
		});
		expect(next).not.toHaveProperty("sections");
		expect(next).not.toHaveProperty("personalSections");
	});
});

describe("renameCatalogInWorkspaceLayout", () => {
	test("keeps the original position in nested folders and independently renames the personal reference", () => {
		const old = { type: "catalog", name: "untitled-2" } as const;
		const renamed = { type: "catalog", name: "guide" } as const;
		const neighbor = { type: "catalog", name: "api" } as const;
		const widget = { type: "shared-widget", id: "widget" } as const;
		const folder = {
			type: "section" as const,
			view: WorkspaceView.folder,
			id: "folder",
			title: "Folder",
			items: [neighbor, old, old],
		};
		const section = { type: "section" as const, id: "docs", title: "Docs", items: [folder] };
		const config: WorkspaceConfig = {
			name: "workspace",
			layout: { items: [renamed, section], personal: { items: [old, widget] } },
		};

		expect(renameCatalogInWorkspaceLayout(config, old.name, renamed.name).layout).toEqual({
			items: [{ ...section, items: [{ ...folder, items: [neighbor, renamed] }] }],
			personal: { items: [renamed, widget] },
		});
		expect(folder.items).toEqual([neighbor, old, old]);
	});

	test("migrates a changed legacy personal layout and preserves the shared layout", () => {
		const config: WorkspaceConfig = {
			name: "workspace",
			groups: { shared: { title: "Shared", catalogs: ["api"] } },
			personalSections: { mine: { title: "Mine", catalogs: ["untitled"] } },
		};
		const next = renameCatalogInWorkspaceLayout(config, "untitled", "guide");
		expect(next.layout).toEqual({
			items: [{ type: "section", id: "shared", title: "Shared", items: [{ type: "catalog", name: "api" }] }],
			personal: {
				items: [{ type: "section", id: "mine", title: "Mine", items: [{ type: "catalog", name: "guide" }] }],
			},
		});
		expect(next).not.toHaveProperty("personalSections");
	});

	test("leaves the config intact when the old name is absent or the name is unchanged", () => {
		const config: WorkspaceConfig = { name: "workspace", layout: { items: [{ type: "catalog", name: "guide" }] } };
		expect(renameCatalogInWorkspaceLayout(config, "untitled", "guide")).toBe(config);
		expect(renameCatalogInWorkspaceLayout(config, "guide", "guide")).toBe(config);
	});
});
