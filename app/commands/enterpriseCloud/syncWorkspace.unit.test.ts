/** @jest-environment node */
import type Context from "@core/Context/Context";
import syncWorkspace from "./syncWorkspace";

const mockGetUserSettings = jest.fn();
jest.mock("@ext/enterprise-cloud/GesCloudApi", () => ({
	GesCloudApi: jest.fn().mockImplementation(() => ({ getUserSettings: mockGetUserSettings })),
}));
jest.mock("@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData", () => ({
	getEnterpriseSourceData: (sources) => sources[0],
}));

const ctx = { user: { isLogged: true, info: { mail: "user@example.com" } } } as Context;
const id = "01234567-89ab-cdef-0123-456789abcdef";
const layout = { items: [{ type: "widget", id, widget: "content", w: 2, h: 4, props: {} }] };
const remote = { source: { token: "token" }, workspace: { layout, widgets: [{ id, markdown: "new", resources: {} }] } };

const setup = (initialMarkdown = "old") => {
	let markdown = initialMarkdown;
	let config = { layout, sections: null };
	const set = jest.fn((key: string, value: unknown) => {
		config = { ...config, [key]: value };
	});
	const save = jest.fn();
	const sync = jest.fn(async (docs) => {
		if (docs.length) markdown = docs[0].markdown;
	});
	const setSourceData = jest.fn();
	// biome-ignore lint/style/useNamingConvention: Command keeps its app and commands in private fields
	const command = syncWorkspace as unknown as { _app: unknown; _commands: unknown };
	command._app = {
		wm: {
			workspaces: () => [{ path: "/cloud", enterpriseCloud: { url: "https://cloud.test" } }],
			getWorkspaceConfig: () => ({ config: { inner: () => config, set, save } }),
			getWorkspaceAssets: () => ({
				widgets: {
					getMarkdown: async () => markdown,
					sync,
				},
			}),
		},
		rp: { getSourceDatas: () => [{ token: "token", userEmail: "user@example.com" }], setSourceData },
		conf: { isReadOnly: false },
	};
	command._commands = { enterpriseCloud: { clearWorkspace: { do: jest.fn() } } };
	mockGetUserSettings.mockResolvedValue({ data: remote });
	return { set, save, sync, setSourceData };
};

describe("Cloud workspace sync", () => {
	it("does not refresh an identical layout with a different JSON property order", async () => {
		const { set } = setup("new");
		const reordered = { items: [{ props: {}, h: 4, w: 2, widget: "content", id, type: "widget" }] };
		mockGetUserSettings.mockResolvedValue({
			data: { ...remote, workspace: { ...remote.workspace, layout: reordered } },
		});
		await expect(syncWorkspace.do({ ctx })).resolves.toBe("unchanged");
		expect(set).not.toHaveBeenCalled();
	});
	it("does not refresh a workspace whose local config reads its missing sections as null", async () => {
		const { set } = setup("new");
		mockGetUserSettings.mockResolvedValue({
			data: { ...remote, workspace: { ...remote.workspace, sections: {} } },
		});
		await expect(syncWorkspace.do({ ctx })).resolves.toBe("unchanged");
		expect(set).not.toHaveBeenCalled();
	});

	it("applies a changed content hash even when the token is unchanged, then stabilizes", async () => {
		const { sync } = setup();
		mockGetUserSettings.mockResolvedValue({
			data: { ...remote, workspace: { layout: { items: [{ ...layout.items[0], hash: "new-hash" }] } } },
		});
		await expect(syncWorkspace.do({ ctx })).resolves.toBe("workspaceUpdated");
		expect(sync).not.toHaveBeenCalled();
		await expect(syncWorkspace.do({ ctx })).resolves.toBe("unchanged");
	});
	it("writes and removes files before publishing the changed layout", async () => {
		const { sync, set, save } = setup();
		const addedId = "11234567-89ab-cdef-0123-456789abcdef";
		const added = { id: addedId, markdown: "added", resources: {} };
		mockGetUserSettings.mockResolvedValue({
			data: {
				...remote,
				workspace: { layout: { items: [{ ...layout.items[0], id: addedId }] }, widgets: [added] },
			},
		});
		await expect(syncWorkspace.do({ ctx })).resolves.toBe("workspaceUpdated");
		expect(sync).toHaveBeenCalledWith([], [id], []);
		expect(sync.mock.invocationCallOrder[0]).toBeLessThan(set.mock.invocationCallOrder[0]);
		expect(save).toHaveBeenCalled();
	});
	it("does not publish layout if writing assets fails", async () => {
		const { sync, set } = setup();
		sync.mockRejectedValue(new Error("disk full"));
		mockGetUserSettings.mockResolvedValue({ data: { ...remote, workspace: { layout: { items: [] } } } });
		await expect(syncWorkspace.do({ ctx })).rejects.toThrow("disk full");
		expect(set).not.toHaveBeenCalled();
	});
	it("reports a renewed token even when applying the workspace fails", async () => {
		const { sync, set, setSourceData } = setup();
		sync.mockRejectedValue(new Error("disk full"));
		mockGetUserSettings.mockResolvedValue({
			data: { ...remote, source: { token: "new-token" }, workspace: { layout: { items: [] } } },
		});
		await expect(syncWorkspace.do({ ctx })).resolves.toBe("tokenUpdated");
		expect(setSourceData).toHaveBeenCalledWith(ctx, { token: "new-token" }, "/cloud");
		expect(set).not.toHaveBeenCalled();
	});
	it("keeps token renewal without refreshing an identical workspace", async () => {
		const { setSourceData } = setup("new");
		mockGetUserSettings.mockResolvedValue({ data: { ...remote, source: { token: "new-token" } } });
		await expect(syncWorkspace.do({ ctx })).resolves.toBe("tokenUpdated");
		expect(setSourceData).toHaveBeenCalled();
	});
});
