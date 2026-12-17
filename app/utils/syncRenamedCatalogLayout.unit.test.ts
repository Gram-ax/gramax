/** @jest-environment node */
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import YamlFileConfig from "@core/utils/YamlFileConfig";
import type { Workspace } from "@ext/workspace/Workspace";
import type { WorkspaceConfig, WorkspaceLayoutItem } from "@ext/workspace/WorkspaceConfig";
import { syncRenamedCatalogLayout } from "./syncRenamedCatalogLayout";

const gesUrl = "https://ges.example";
const cloudUrl = "https://cloud.example";
const ctx = {} as Context;
const catalog = (name: string): WorkspaceLayoutItem => ({ type: "catalog", name });
const setup = (props: Partial<WorkspaceConfig>) => {
	const config = YamlFileConfig.dummy<WorkspaceConfig>();
	config.update({ name: "workspace", ...props });
	const workspace = { yaml: () => config, path: () => "/workspace" } as Workspace;
	const getSourceDatas = jest.fn(() => [{ domain: "ges.example", token: "token" }]);
	const app = { rp: { getSourceDatas } } as unknown as Application;
	const fetchMock = jest.spyOn(global, "fetch");
	return {
		fetchMock,
		getSourceDatas,
		sync: () => syncRenamedCatalogLayout(app, workspace, ctx, "untitled", "guide"),
	};
};

afterEach(() => jest.restoreAllMocks());

test("saves the latest shared GES layout without sending widget content", async () => {
	const { fetchMock, getSourceDatas, sync } = setup({ enterprise: { gesUrl } });
	const section = { type: "section", id: "shared", title: "Shared", items: [catalog("untitled"), catalog("api")] };
	const widget = {
		type: "widget",
		widget: "content",
		id: "01234567-89ab-cdef-0123-456789abcdef",
		w: 2,
		h: 4,
		props: {},
	};
	fetchMock
		.mockResolvedValueOnce(Response.json({ layout: { items: [widget, section] } }))
		.mockResolvedValueOnce(new Response(null));

	await sync();

	expect(getSourceDatas).toHaveBeenCalledWith(ctx, "/workspace");
	expect(fetchMock).toHaveBeenLastCalledWith(
		`${gesUrl}/enterprise/config/workspace/layout/set`,
		expect.objectContaining({
			headers: { "Content-Type": "application/json", Authorization: "Bearer token" },
			body: JSON.stringify([widget, { ...section, items: [catalog("guide"), catalog("api")] }]),
		}),
	);
});

test.each([200, 403])("saves the Cloud personal layout even when the shared save returns %i", async (status) => {
	const { fetchMock, sync } = setup({ enterpriseCloud: { url: cloudUrl } });
	const widget = { type: "shared-widget", id: "01234567-89ab-cdef-0123-456789abcdef" };
	const layout = { items: [catalog("untitled")], personal: { items: [widget, catalog("untitled")] } };
	fetchMock
		.mockResolvedValueOnce(Response.json({ workspace: { layout } }))
		.mockResolvedValueOnce(Response.json({ hashes: {} }, { status }))
		.mockResolvedValueOnce(Response.json({ hashes: {} }));

	await sync();

	expect(fetchMock).toHaveBeenNthCalledWith(
		2,
		`${cloudUrl}/enterprise-cloud/workspace/layout/set`,
		expect.objectContaining({ body: JSON.stringify({ items: [catalog("guide")], widgets: [] }) }),
	);
	expect(fetchMock).toHaveBeenNthCalledWith(
		3,
		`${cloudUrl}/enterprise-cloud/workspace/layout/personal/set`,
		expect.objectContaining({ body: JSON.stringify({ items: [widget, catalog("guide")], widgets: [] }) }),
	);
});

test("skips saving Cloud views where the renamed catalog has no placement", async () => {
	const { fetchMock, sync } = setup({ enterpriseCloud: { url: cloudUrl } });
	fetchMock.mockResolvedValueOnce(Response.json({ workspace: { layout: { items: [catalog("guide")] } } }));

	await sync();

	expect(fetchMock).toHaveBeenCalledTimes(1);
});

test("keeps local workspaces offline", async () => {
	const { fetchMock, sync } = setup({});

	await sync();

	expect(fetchMock).not.toHaveBeenCalled();
});
