/** @jest-environment node */
import preview from "@app/commands/enterprise/notifications/broadcast/preview";
import send from "@app/commands/enterprise/notifications/broadcast/send";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type Path from "@core/FileProvider/Path/Path";
import { gitBlobOid } from "@ext/enterprise/notifications/broadcast/gitBlobOid";
import { resolveBroadcast } from "@ext/enterprise/notifications/broadcast/resolveBroadcast";

const mockWorking = new Map([
	["checkout/docs/A.md", "Local A"],
	["checkout/docs/B.md", "Local B"],
]);
let mockMainBranch: string | null;
let mockCurrentBranch: string;
const mockSend = jest.fn();
const mockPreview = jest.fn();
const mockGes = {
	api: { sendBroadcast: mockSend, previewBroadcast: mockPreview },
	token: "publisher",
};
jest.mock("@ext/enterprise/logic/enterpriseApiFor", () => ({
	enterpriseApiFor: async () => mockGes,
	requireEnterpriseApi: async () => mockGes,
}));
jest.mock("@ext/enterprise/notifications/getResourceConfig", () => ({
	getResourceConfig: async () => (mockMainBranch === null ? null : { mainBranch: mockMainBranch }),
}));
jest.mock("@ext/enterprise/utils/getGesUserToken", () => ({ getGesUserToken: () => "token" }));
jest.mock("@ext/enterprise/notifications/logic/catalogOf", () => ({
	catalogOf: async () => ({
		resourceId: "bank/cards",
		catalog: {
			props: { title: "Cards" },
			repo: { gvc: { getCurrentBranch: () => Promise.resolve(mockCurrentBranch) } },
			findItemByItemRef: (ref: { path: Path }) =>
				mockWorking.has(ref.path.value)
					? { ref, getTitle: () => "Budget", getFileName: () => ref.path.value }
					: undefined,
			getRepositoryRelativePath: (ref: { path: Path }) => ({ value: ref.path.value.slice("checkout/".length) }),
		},
	}),
}));
const fp = {
	getItemRef: (path: Path) => ({ path }),
	readAsBinary: async (path: Path) => Buffer.from(mockWorking.get(path.value)),
};
const app = {
	wm: {
		current: () => ({
			getFileProvider: () => fp,
			config: async () => ({ enterprise: { gesUrl: "https://ges" } }),
			path: () => "workspace",
		}),
	},
	rp: { getSourceDatas: () => [] },
} as unknown as Application;
const ctx = {} as Context;
const request = { catalogName: "cards", groups: ["support"], articles: ["checkout/docs/A.md"] };
const message = { ...request, title: "Update", body: "", operationId: "a18259df-bd21-4547-bab1-b6fa36aaea4d" };

beforeEach(() => {
	jest.clearAllMocks();
	mockCurrentBranch = "release/docs";
	mockMainBranch = "release/docs";
	Reflect.set(send, "_app", app);
	Reflect.set(preview, "_app", app);
});

test("reports the editor branch and working copy hashes so GES can compare the published files", async () => {
	const resolved = await resolveBroadcast(app, ctx, request);
	expect(resolved.draft.mainBranch).toBe("release/docs");
	expect(resolved.draft.articles[0]).toEqual({
		path: "docs/A.md",
		title: "Budget",
		version: await gitBlobOid(Buffer.from("Local A")),
	});
});

test("maps the warning to the selected file even when another article has the same title", async () => {
	mockPreview.mockResolvedValue({
		recipients: 1,
		withoutAccess: {},
		articleWarnings: { "docs/B.md": "changed", "docs/A.md": "unpublished" },
	});
	const result = await preview.do({ ctx, request: { ...request, articles: ["checkout/docs/B.md"] } });
	expect(result).toMatchObject({
		changed: ["Budget"],
		unpublished: [],
		articleWarnings: { "checkout/docs/B.md": "changed" },
	});
});

test("send explains when the selected file was removed since the form opened", async () => {
	await expect(send.do({ ctx, request: { ...message, articles: ["checkout/missing.md"] } })).resolves.toEqual({
		problem: expect.stringContaining("checkout/missing.md"),
	});
	expect(mockSend).not.toHaveBeenCalled();
});
test("multiple articles are refused before calling GES", async () => {
	await expect(send.do({ ctx, request: { ...message, articles: [...mockWorking.keys()] } })).resolves.toEqual({
		problem: expect.stringContaining("an article or section"),
	});
	expect(mockSend).not.toHaveBeenCalled();
});

test.each([
	["", "Choose the main branch"],
	["feature", "switch to the main branch"],
	[null, "Cannot check"],
])("rechecks main branch on send after preview (%s)", async (main, error) => {
	await resolveBroadcast(app, ctx, request);
	mockMainBranch = main;
	await expect(send.do({ ctx, request: message })).resolves.toEqual({ problem: expect.stringContaining(error) });
	expect(mockSend).not.toHaveBeenCalled();
});
