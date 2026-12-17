/** @jest-environment node */

import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import addWorkspace from "./addWorkspace";

const mockGetUserSettings = jest.fn();
jest.mock("@ext/enterprise-cloud/GesCloudApi", () => ({
	GesCloudApi: jest.fn().mockImplementation(() => ({ getUserSettings: mockGetUserSettings })),
}));

const id = "01234567-89ab-cdef-0123-456789abcdef";
const layout = { items: [{ type: "widget", id, widget: "content", w: 2, h: 4, props: {} }] };
const settings = {
	source: { userEmail: "user@example.com", userName: "User" },
	workspace: { id: "org", name: "Cloud", layout, widgets: [{ id, markdown: "text", resources: {} }] },
};

const setup = (existing: boolean, response: object = settings) => {
	const path = "/mnt/org";
	const oldLayout = { items: [{ ...layout.items[0], id: "11234567-89ab-cdef-0123-456789abcdef" }] };
	const sync = jest.fn();
	const create = jest.fn();
	const edit = jest.fn();
	const setWorkspace = jest.fn();
	let current: { layout?: object } = existing ? { layout: oldLayout } : {};
	const config = {
		inner: () => current,
		set: jest.fn((key: string, value: unknown) => {
			current = { ...current, [key]: value };
		}),
		save: jest.fn(),
	};
	// biome-ignore lint/style/useNamingConvention: Command keeps its app and commands in private fields
	const command = addWorkspace as unknown as { _app: unknown; _commands: unknown };
	command._app = {
		wm: {
			defaultPath: () => new Path("/mnt/default"),
			workspaces: () => (existing ? [{ path, enterpriseCloud: { url: "https://cloud.test" } }] : []),
			getWorkspaceConfig: () => ({ config }),
			getWorkspaceAssets: () => ({
				widgets: {
					getMarkdown: async () => null,
					ids: async () => (existing ? [oldLayout.items[0].id] : []),
					sync,
				},
			}),
			setWorkspace,
		},
		enterpriseCloudManager: { getConfig: async () => ({ url: "https://cloud.test" }) },
		settings: { set: jest.fn() },
		amp: { current: () => ({ setUser: jest.fn() }) },
		conf: { isReadOnly: false },
	};
	command._commands = {
		workspace: { create: { do: create }, edit: { do: edit } },
		storage: { sourceData: { setSourceData: { do: jest.fn() } } },
	};
	mockGetUserSettings.mockResolvedValue({ data: response });
	return { sync, create, edit, oldLayout, setWorkspace, config };
};

describe("Cloud workspace initialization", () => {
	it("adding the workspace saves the tools project path from userSettings", async () => {
		const { create } = setup(false, { ...settings, toolsRepository: "org/ws/workspace-tools" });
		await addWorkspace.do({ ctx: {} as Context });
		expect(create.mock.calls[0][0].config).toMatchObject({
			path: "/mnt/org",
			toolsRepository: "org/ws/workspace-tools",
		});
	});

	it("signing in to an existing workspace saves the tools path and reinitializes it", async () => {
		const { edit, setWorkspace } = setup(true, { ...settings, toolsRepository: "org/ws/workspace-tools" });
		await addWorkspace.do({ ctx: {} as Context });
		expect(edit.mock.calls[0][0].data).toMatchObject({ toolsRepository: "org/ws/workspace-tools" });
		expect(setWorkspace).toHaveBeenCalledWith("/mnt/org");
	});

	it("takes the tools path from the top level, never from the workspace", async () => {
		const { create } = setup(false, {
			...settings,
			workspace: { ...settings.workspace, toolsRepository: "org/ws/workspace-tools" },
		});
		await addWorkspace.do({ ctx: {} as Context });
		expect(create.mock.calls[0][0].config).toHaveProperty("toolsRepository", undefined);
	});

	it("registers a new workspace and saves metadata without downloading widget files", async () => {
		const { sync, create, config } = setup(false);
		await addWorkspace.do({ ctx: {} as Context });
		expect(create.mock.calls[0][0].config).not.toHaveProperty("layout");
		expect(sync).not.toHaveBeenCalled();
		expect(config.set).toHaveBeenCalledWith("layout", layout);
		expect(config.save).toHaveBeenCalled();
	});
	it("overwrites stale workspace.yaml fields on disk when adding a workspace that is not in the list", async () => {
		const { create, edit, setWorkspace } = setup(false, {
			...settings,
			toolsRepository: "org/ws/workspace-tools",
		});
		await addWorkspace.do({ ctx: {} as Context });
		expect(create).toHaveBeenCalledTimes(1);
		expect(edit).toHaveBeenCalledTimes(1);
		expect(create.mock.invocationCallOrder[0]).toBeLessThan(edit.mock.invocationCallOrder[0]);
		expect(edit.mock.calls[0][0].data).toMatchObject({
			path: "/mnt/org",
			toolsRepository: "org/ws/workspace-tools",
			enterpriseCloud: { url: "https://cloud.test" },
		});
		expect(setWorkspace).not.toHaveBeenCalled();
	});

	it("keeps the local layout while updating an existing workspace, then prunes removed IDs", async () => {
		const { sync, create, edit, oldLayout, config } = setup(true);
		await addWorkspace.do({ ctx: {} as Context });
		expect(create).not.toHaveBeenCalled();
		expect(edit.mock.calls[0][0].data).not.toHaveProperty("layout");
		expect(sync).toHaveBeenCalledTimes(1);
		expect(sync.mock.calls[0]).toEqual([[], [oldLayout.items[0].id], []]);
		expect(edit.mock.invocationCallOrder[0]).toBeLessThan(sync.mock.invocationCallOrder[0]);
		expect(sync.mock.invocationCallOrder[0]).toBeLessThan(config.set.mock.invocationCallOrder[0]);
	});
});
