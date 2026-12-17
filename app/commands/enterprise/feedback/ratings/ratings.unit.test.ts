import Path from "@core/FileProvider/Path/Path";
import getRating from "./get";
import setRating from "./set";

const mockGetRating = jest.fn();
const mockSetRating = jest.fn();
const mockToken = jest.fn();
const mockResourceId = jest.fn();

jest.mock("@ext/enterprise/feedback/FeedbackApi", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: jest.fn().mockImplementation(() => ({
		getRating: mockGetRating,
		setRating: mockSetRating,
	})),
}));
jest.mock("@ext/article/utils/getArticleBreadcrumbs", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: async () => [{ title: "Guide", url: "/docs/guide" }],
}));
jest.mock("@ext/enterprise/feedback/logic/commentMarkdown", () => ({ commentMarkdown: () => ({}) }));
jest.mock("@ext/enterprise/utils/getGesUserToken", () => ({ getGesUserToken: () => mockToken() }));
jest.mock("@ext/enterprise/notifications/logic/catalogResourceId", () => ({
	catalogResourceId: () => mockResourceId(),
}));

type Setup = {
	enterprise?: { gesUrl?: string; modules?: { feedback?: boolean } } | null;
	catalogProps?: Record<string, unknown>;
	hasCatalog?: boolean;
	hasArticle?: boolean;
};

const ARTICLE = { logicPath: "docs/guide/start", getTitle: () => "Start" };

const bind = (command: object, { enterprise, catalogProps = {}, hasCatalog = true, hasArticle = true }: Setup) => {
	const catalog = {
		name: "docs",
		props: catalogProps,
		findItemByItemPath: () => (hasArticle ? ARTICLE : undefined),
		deref: { relativeLogicPath: (logicPath: string) => logicPath.replace("docs/", "") },
		getRepositoryRelativePath: () => ({ value: "docs/guide/start.md" }),
	};
	const workspace = {
		config: async () => ({
			enterprise: enterprise === undefined ? { gesUrl: "https://ges", modules: { feedback: true } } : enterprise,
		}),
		getCatalog: async () => (hasCatalog ? catalog : null),
		path: () => "workspace",
	};
	Reflect.set(command, "_app", {
		wm: { current: () => workspace },
		rp: { getSourceDatas: () => [] },
		conf: { basePath: { value: "/help" } },
	});
};

const ARTICLE_FOR_GES = {
	catalog: "docs",
	article: "guide/start",
	title: "Start",
	file: "docs/guide/start.md",
	catalogTitle: "docs",
	titlePath: ["Guide"],
	portalUrl: "https://portal.bank.ru/help",
};
const getArgs = {
	ctx: { domain: "https://portal.bank.ru" } as never,
	catalogName: "docs",
	articlePath: new Path("guide/start.md"),
};

beforeEach(() => {
	jest.clearAllMocks();
	mockToken.mockReturnValue("reader-token");
	mockResourceId.mockResolvedValue("bank/docs");
	mockGetRating.mockResolvedValue({ ...SCALE, value: null, reason: null });
	mockSetRating.mockResolvedValue({ success: true });
});

const SCALE = { kind: "scale", explainUpTo: 2 };

describe("enterprise/feedback/ratings/get", () => {
	test("answers with the reader's own vote", async () => {
		bind(getRating, {});
		mockGetRating.mockResolvedValue({ ...SCALE, value: 4, reason: "Устарело" });

		await expect(getRating.do(getArgs)).resolves.toEqual({ kind: "ready", rating: SCALE, mine: 4 });
	});

	test("hands GES the article as the server knows it, not as a reader says it", async () => {
		bind(getRating, {});

		await getRating.do(getArgs);

		expect(mockGetRating).toHaveBeenCalledWith(ARTICLE_FOR_GES);
	});

	test.each([
		["no GES", { enterprise: { modules: { feedback: true } } }],
		["no enterprise config", { enterprise: null }],
		["the module off", { enterprise: { gesUrl: "https://ges", modules: { feedback: false } } }],
		["a version page", { catalogProps: { resolvedVersion: { name: "v1" } } }],
		["the catalog turning the rating off", { catalogProps: { portal: { rating: false } } }],
		["no such catalog", { hasCatalog: false }],
		["no such article", { hasArticle: false }],
	] as [string, Setup][])("is off with %s, and GES is not asked", async (_, setup) => {
		bind(getRating, setup);

		await expect(getRating.do(getArgs)).resolves.toEqual({ kind: "off" });
		expect(mockGetRating).not.toHaveBeenCalled();
	});

	test("is off for a catalog that is not a GES resource", async () => {
		bind(getRating, {});
		mockResourceId.mockResolvedValue(null);

		await expect(getRating.do(getArgs)).resolves.toEqual({ kind: "off" });
	});

	test("answers guest without a reader token, and GES is not asked", async () => {
		bind(getRating, {});
		mockToken.mockReturnValue(undefined);

		await expect(getRating.do(getArgs)).resolves.toEqual({ kind: "guest" });
		expect(mockGetRating).not.toHaveBeenCalled();
	});

	test("keeps the other portal switches from turning the rating off", async () => {
		bind(getRating, { catalogProps: { portal: { comments: false, download: false } } });

		await expect(getRating.do(getArgs)).resolves.toEqual({ kind: "ready", rating: SCALE, mine: null });
	});

	test("is off when GES refuses or does not answer", async () => {
		bind(getRating, {});
		mockGetRating.mockResolvedValueOnce(null);
		await expect(getRating.do(getArgs)).resolves.toEqual({ kind: "off" });

		mockGetRating.mockRejectedValueOnce(new Error("timeout"));
		await expect(getRating.do(getArgs)).resolves.toEqual({ kind: "off" });
	});
});

describe("enterprise/feedback/ratings/set", () => {
	const setArgs = (value: unknown, reason?: unknown) => ({ ...getArgs, value, reason });

	test.each([0, 1, 5])("sends the mark %p, GES checks it against the kind the workspace rates by", async (value) => {
		bind(setRating, {});

		await expect(setRating.do(setArgs(value))).resolves.toEqual({ success: true });
		expect(mockSetRating).toHaveBeenCalledWith(ARTICLE_FOR_GES, value, undefined);
	});

	test("sends the explanation with its mark", async () => {
		bind(setRating, {});

		await expect(setRating.do(setArgs(2, "Нет примера"))).resolves.toEqual({ success: true });
		expect(mockSetRating).toHaveBeenCalledWith(ARTICLE_FOR_GES, 2, "Нет примера");
	});

	test.each([42, "x".repeat(2001)])("sends nothing for the explanation %p", async (reason) => {
		bind(setRating, {});

		await expect(setRating.do(setArgs(2, reason))).resolves.toEqual({ success: false });
		expect(mockSetRating).not.toHaveBeenCalled();
	});

	test.each([undefined, null, true, "3", -1, 6, 2.5])("sends nothing for the value %p", async (value) => {
		bind(setRating, {});

		await expect(setRating.do(setArgs(value))).resolves.toEqual({ success: false });
		expect(mockSetRating).not.toHaveBeenCalled();
	});

	test("sends nothing for a guest, with the rating off, or on a version page", async () => {
		bind(setRating, {});
		mockToken.mockReturnValue(undefined);
		await expect(setRating.do(setArgs(5))).resolves.toEqual({ success: false });

		mockToken.mockReturnValue("reader-token");
		bind(setRating, { catalogProps: { portal: { rating: false } } });
		await expect(setRating.do(setArgs(5))).resolves.toEqual({ success: false });

		bind(setRating, { catalogProps: { resolvedVersion: { name: "v1" } } });
		await expect(setRating.do(setArgs(5))).resolves.toEqual({ success: false });

		expect(mockSetRating).not.toHaveBeenCalled();
	});

	test("answers false when GES refuses", async () => {
		bind(setRating, {});
		mockSetRating.mockResolvedValue({ success: false });

		await expect(setRating.do(setArgs(5))).resolves.toEqual({ success: false });
	});

	test("answers false instead of failing when GES is unreachable", async () => {
		bind(setRating, {});
		mockSetRating.mockRejectedValue(new Error("fetch failed"));

		await expect(setRating.do(setArgs(5))).resolves.toEqual({ success: false });
	});
});
