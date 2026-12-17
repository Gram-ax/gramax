import Path from "@core/FileProvider/Path/Path";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import { enterpriseApiFor } from "@ext/enterprise/logic/enterpriseApiFor";
import { catalogOf } from "@ext/enterprise/notifications/logic/catalogOf";
import { catalogResourceId } from "@ext/enterprise/notifications/logic/catalogResourceId";
import { importSubscriptionsOnOpen } from "@ext/enterprise/notifications/logic/importCatalogSubscriptions";
import subscriptions from "./subscriptions";

jest.mock("@core/Api/middleware/CatalogReadMiddleware", () => ({
	CatalogReadMiddleware: jest.fn(() => ({ forCommand: jest.fn() })),
}));
jest.mock("@core/Api/middleware/MainMiddleware", () => ({
	MainMiddleware: jest.fn(() => ({ forCommand: jest.fn() })),
}));
jest.mock("@ext/enterprise/notifications/logic/catalogOf", () => ({ catalogOf: jest.fn() }));
jest.mock("@ext/enterprise/notifications/logic/catalogResourceId", () => ({ catalogResourceId: jest.fn() }));
jest.mock("@ext/enterprise/logic/enterpriseApiFor", () => ({ enterpriseApiFor: jest.fn() }));
const setup = () => {
	const state = {
		mainBranch: "master",
		canManage: true,
		legacyImported: true,
		enabled: true,
		includeChildren: false,
		includeComments: true,
		subscribers: [],
		via: [],
	};
	const api = {
		getSubscriptionState: jest.fn().mockResolvedValue(state),
		saveSubscription: jest.fn().mockResolvedValue(state),
		getSubscriberCandidates: jest.fn().mockResolvedValue([]),
		previewSubscribers: jest.fn().mockResolvedValue([]),
	};
	const article = { type: ItemType.article, ref: {}, getTitle: () => "Article" };
	const catalog = {
		findItemByItemRef: jest.fn().mockReturnValue(article),
		getRepositoryRelativePath: () => new Path("cards/life.md"),
		getItemRefPath: (path: Path) => new Path(`catalog/${path.value}`),
		props: { title: "Catalog" },
		repo: { gvc: { getCurrentBranch: jest.fn().mockResolvedValue("draft"), getPath: () => new Path("catalog") } },
	};
	const fp = { getItemRef: jest.fn().mockReturnValue({}) };
	Reflect.set(subscriptions, "_app", { wm: { current: () => ({ getFileProvider: () => fp }) } });
	jest.mocked(catalogOf).mockResolvedValue({ catalog, resourceId: "bank/cards" } as never);
	jest.mocked(enterpriseApiFor).mockResolvedValue({ api, token: "publisher" } as never);
	const args = {
		ctx: {} as never,
		catalogName: "catalog",
		path: "catalog/cards/life.md",
		operation: "state",
		query: "",
	};
	return { state, api, article, catalog, fp, args };
};

beforeEach(() => {
	jest.clearAllMocks();
});

test("opening a catalog as an editor imports the published snapshot without opening settings", async () => {
	const s = setup();
	jest.mocked(catalogResourceId).mockResolvedValue("bank/cards");
	const workspace = { getFileProvider: () => s.fp };
	const app = { wm: { current: jest.fn(() => workspace) } };
	let branch = "master";
	const user = {
		type: "enterprise",
		getEnterpriseInfo: () => ({ catalogsProps: { cards: { mainBranch: branch } } }),
	};
	const opened = { ...s.catalog, deref: s.catalog, ctx: { user }, name: "cards" };
	await importSubscriptionsOnOpen(app as never, workspace as never, opened as never);
	await importSubscriptionsOnOpen(app as never, workspace as never, opened as never);
	expect(enterpriseApiFor).toHaveBeenCalledWith(app, opened.ctx, workspace);
	expect(s.api.getSubscriptionState).toHaveBeenCalledTimes(1);

	branch = "new-main";
	s.api.getSubscriptionState.mockResolvedValue({ ...s.state, mainBranch: branch, legacyImported: true });
	await importSubscriptionsOnOpen(app as never, workspace as never, opened as never);
	expect(s.api.getSubscriptionState).toHaveBeenCalledTimes(2);
});

describe("notification subscription command", () => {
	test.each(["catalog", "api"])("returns unavailable when %s is absent", async (missing) => {
		const s = setup();
		if (missing === "catalog") jest.mocked(catalogOf).mockResolvedValue(null);
		else jest.mocked(enterpriseApiFor).mockResolvedValue(null);
		expect(await subscriptions.do(s.args)).toBeNull();
		expect(s.api.getSubscriptionState).not.toHaveBeenCalled();
	});
	test("returns unavailable for an unknown article", async () => {
		const s = setup();
		s.catalog.findItemByItemRef.mockReturnValue(undefined);
		expect(await subscriptions.do(s.args)).toBeNull();
	});
	test.each([ItemType.article, ItemType.category])(
		"maps %s to its repository target and current branch",
		async (type) => {
			const s = setup();
			s.article.type = type;
			const result = await subscriptions.do(s.args);
			expect(result).toMatchObject({
				target: {
					resourceId: "bank/cards",
					path: "cards/life.md",
					nodeKind: type === ItemType.article ? "article" : "section",
					title: "Article",
				},
				currentBranch: "draft",
				hasChildren: type === ItemType.category,
			});
		},
	);
	test("a blank path selects the whole catalog", async () => {
		const s = setup();
		expect(await subscriptions.do({ ...s.args, path: "" })).toMatchObject({
			target: { path: "", nodeKind: "catalog", title: "Catalog" },
			hasChildren: true,
		});
		expect(s.catalog.findItemByItemRef).not.toHaveBeenCalled();
	});
	test.each(["search", "preview"])(
		"%s delegates without reading state or importing legacy settings",
		async (operation) => {
			const s = setup();
			const subscribers = [{ kind: "group" as const, value: "operators", name: "Operators" }];
			await subscriptions.do({
				...s.args,
				operation,
				query: "query",
				kind: "group",
				selection: { enabled: true, includeComments: false, subscribers },
			});
			if (operation === "search")
				expect(s.api.getSubscriberCandidates).toHaveBeenCalledWith(
					"publisher",
					expect.objectContaining({ path: "cards/life.md" }),
					"query",
					"group",
				);
			else expect(s.api.previewSubscribers).toHaveBeenCalledWith("publisher", expect.anything(), subscribers);
			expect(s.api.getSubscriptionState).not.toHaveBeenCalled();
		},
	);
	test("maps inherited repository paths back to settings references", async () => {
		const s = setup();
		s.api.getSubscriptionState.mockResolvedValue({
			...s.state,
			via: [
				{ path: "", kind: "catalog", title: "Catalog" },
				{ path: "cards/_index.md", kind: "section", title: "Cards" },
			],
		} as never);
		expect(await subscriptions.do(s.args)).toMatchObject({
			via: [{ refPath: "" }, { refPath: "catalog/cards/_index.md" }],
		});
	});
	test("parses save and preview bodies but ignores a body on read operations", () => {
		const selection = { enabled: false };
		for (const operation of ["save", "preview", "state", "search"]) {
			expect(subscriptions.params({} as never, { operation, catalogName: "catalog" }, selection)).toMatchObject({
				operation,
				path: "",
				query: "",
				selection: ["save", "preview"].includes(operation) ? selection : undefined,
			});
		}
	});
});
