/** @jest-environment node */
import { GesError } from "@ext/enterprise/errors/GesError";
import type { HomeLayoutEditScope } from "@ext/workspace/layout/homeLayoutTypes";
import type { WidgetPayload } from "@ext/workspace/layout/widgetDocuments";
import type { WorkspaceLayoutItem } from "@ext/workspace/WorkspaceConfig";
import { GesCloudApi } from "./GesCloudApi";

const url = "https://org01.gramax.test";
const textId = "01234567-89ab-cdef-0123-456789abcdef";
const htmlId = "11234567-89ab-cdef-0123-456789abcdef";
const keptId = "21234567-89ab-cdef-0123-456789abcdef";
const hash = "a".repeat(64);
const html = (id: string, props: object): WorkspaceLayoutItem => ({
	type: "widget",
	widget: "html",
	id,
	w: 2,
	h: 2,
	props,
});
const respond = (status: number, body?: unknown) =>
	jest
		.spyOn(global, "fetch")
		.mockResolvedValue(new Response(body === undefined ? null : JSON.stringify(body), { status }));

describe("GesCloudApi.saveWorkspaceLayout", () => {
	afterEach(() => jest.restoreAllMocks());

	it.each<[HomeLayoutEditScope, string, string]>([
		["global", "layout/set", ""],
		["global", "layout/set", "<p>Edited</p>"],
		["personal", "layout/personal/set", ""],
		["personal", "layout/personal/set", "<p>Edited</p>"],
	])("sends HTML only in widget payloads to the %s endpoint %s: %j", async (scope, path, markup) => {
		const fetchMock = respond(200, { hashes: { [textId]: hash, [htmlId]: hash, [keptId]: hash } });
		const items: WorkspaceLayoutItem[] = [
			{ type: "widget", widget: "content", id: textId, w: 2, h: 4, props: {} },
			html(htmlId, { html: markup }),
			{ type: "section", id: "section", title: "HTML", items: [html(keptId, { html: "<p>Kept</p>" })] },
			{ type: "shared-widget", id: "31234567-89ab-cdef-0123-456789abcdef" },
		];
		const originalItems = structuredClone(items);
		const widgets: WidgetPayload[] = [
			{ type: "content", id: textId, markdown: "**Text**", resources: {} },
			{ type: "html", id: htmlId, html: markup },
		];
		await expect(new GesCloudApi(url).saveWorkspaceLayout(scope, items, widgets)).resolves.toEqual({
			[textId]: hash,
			[htmlId]: hash,
			[keptId]: hash,
		});
		expect(fetchMock).toHaveBeenCalledWith(`${url}/enterprise-cloud/workspace/${path}`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			credentials: "include",
			body: JSON.stringify({
				items: [
					items[0],
					html(htmlId, {}),
					{ type: "section", id: "section", title: "HTML", items: [html(keptId, {})] },
					items[3],
				],
				widgets,
			}),
		});
		expect(items).toEqual(originalItems);
	});

	it("rejects a failed save", async () => {
		respond(500);
		await expect(new GesCloudApi(url).saveWorkspaceLayout("global", [], [])).rejects.toEqual(
			new GesError("unavailable"),
		);
	});

	it.each(["global", "personal"] as const)("recognizes a stale %s layout", async (scope) => {
		respond(400, { reason: "MISSING_WIDGET_CONTENT" });
		await expect(new GesCloudApi(url).saveWorkspaceLayout(scope, [], [])).rejects.toEqual(
			new GesError("workspace-layout-changed"),
		);
	});

	it.each([undefined, {}, { hashes: [] }, { hashes: { [textId]: "../escape" } }, { hashes: { "../x": hash } }])(
		"rejects a save answer without valid content versions: %j",
		async (body) => {
			respond(200, body);
			await expect(new GesCloudApi(url).saveWorkspaceLayout("global", [], [])).rejects.toEqual(
				new GesError("malformed"),
			);
		},
	);
});
