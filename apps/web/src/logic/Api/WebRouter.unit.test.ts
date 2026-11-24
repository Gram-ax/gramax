import type { RouterRule } from "@core/Api/Router";
import Url from "@core-ui/ApiServices/Types/Url";
import WebRouter from "./WebRouter";

jest.mock("@core/RouterPath/RouterPathProvider", () => ({
	// biome-ignore lint/style/useNamingConvention: expected
	__esModule: true,
	default: {
		parsePath: jest.fn((path: string) => ({ catalogName: path.split("/")[1] ?? "" })),
	},
}));

type WebRouterConstructor = new (
	path: string,
	query: object,
	setPath: (path: string, opts?: { replace?: boolean }) => void,
	rules: RouterRule[],
	basePath: string,
) => WebRouter;

const createRouter = () => {
	const setPath = jest.fn();
	const router = new (WebRouter as unknown as WebRouterConstructor)("/catalog/current", {}, setPath, [], "");
	return { router, setPath };
};

const openedWith = (search: string) => {
	Object.defineProperty(window, "location", { value: { search }, writable: true });
};

describe("WebRouter sticky params", () => {
	beforeEach(() => openedWith("?diff=1&mode=markdown"));

	test("a plain move does not carry the sticky params", async () => {
		const { router, setPath } = createRouter();

		await router.pushPath("/catalog/other");
		router.setUrl(Url.from({ pathname: "/catalog/other" }));

		expect(setPath).toHaveBeenNthCalledWith(1, "/catalog/other", { replace: undefined });
		expect(setPath).toHaveBeenNthCalledWith(2, "/catalog/other");
	});

	test("a move that keeps them carries diff and mode to the new article", async () => {
		const { router, setPath } = createRouter();

		await router.pushPath("/catalog/other", undefined, { keepSticky: true, replace: true });
		router.setUrl(Url.from({ pathname: "/catalog/other" }), { keepSticky: true });

		expect(setPath).toHaveBeenNthCalledWith(1, "/catalog/other?diff=1&mode=markdown", { replace: true });
		expect(setPath).toHaveBeenNthCalledWith(2, "/catalog/other?diff=1&mode=markdown");
	});

	test("an explicit query wins over a kept sticky param", async () => {
		const { router, setPath } = createRouter();

		await router.pushPath("/catalog/other", { diff: undefined }, { keepSticky: true });

		expect(setPath).toHaveBeenCalledWith("/catalog/other?mode=markdown", { replace: undefined });
	});
});
