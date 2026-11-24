import RouterPathProvider from "@core/RouterPath/RouterPathProvider";
import { getStickyParams } from "@core-ui/utils/stickyQueryParams";

jest.mock("@core/RouterPath/RouterPathProvider", () => ({
	// biome-ignore lint/style/useNamingConvention: expected
	__esModule: true,
	default: {
		parsePath: jest.fn((path: string) => ({
			catalogName: path.split("/")[1] ?? "",
		})),
	},
}));

const setSearch = (params: Record<string, string>) => {
	Object.defineProperty(window, "location", {
		value: { search: `?${new URLSearchParams(params).toString()}` },
		writable: true,
	});
};

describe("getStickyParams", () => {
	describe("no catalog in path", () => {
		test("returns empty object when path has no catalog", () => {
			setSearch({ view: "table", mode: "markdown" });
			expect(getStickyParams("/")).toEqual({});
		});

		test("returns empty object for a home folder path", () => {
			expect(getStickyParams("/home/docs/guides", "catalog", "?view=table&mode=markdown")).toEqual({});
		});
	});

	describe("view=* pattern", () => {
		test("keeps view with any value", () => {
			setSearch({ view: "table" });
			expect(getStickyParams("/catalog/article")).toEqual({ view: "table" });
		});

		test("keeps view with another value", () => {
			setSearch({ view: "grid" });
			expect(getStickyParams("/catalog/article")).toEqual({ view: "grid" });
		});
	});

	describe("mode=markdown pattern", () => {
		test("keeps mode when value is markdown", () => {
			setSearch({ mode: "markdown" });
			expect(getStickyParams("/catalog/article")).toEqual({ mode: "markdown" });
		});

		test("drops mode when value is not markdown", () => {
			setSearch({ mode: "wysiwyg" });
			expect(getStickyParams("/catalog/article")).toEqual({});
		});

		test("drops mode when value is empty", () => {
			setSearch({ mode: "" });
			expect(getStickyParams("/catalog/article")).toEqual({});
		});
	});

	describe("combined params", () => {
		test("keeps both view and mode=markdown", () => {
			setSearch({ view: "table", mode: "markdown" });
			expect(getStickyParams("/catalog/article")).toEqual({ view: "table", mode: "markdown" });
		});

		test("keeps view but drops mode=wysiwyg", () => {
			setSearch({ view: "table", mode: "wysiwyg" });
			expect(getStickyParams("/catalog/article")).toEqual({ view: "table" });
		});
	});

	describe("unknown params", () => {
		test("drops params not matching any pattern", () => {
			setSearch({ foo: "bar", view: "list" });
			expect(getStickyParams("/catalog/article")).toEqual({ view: "list" });
		});
	});

	describe("explicit search", () => {
		test("reads the passed query instead of window.location", () => {
			setSearch({});
			expect(getStickyParams("/catalog/article", "catalog", "?diff=1&oldScope=HEAD&foo=bar")).toEqual({
				diff: "1",
				oldScope: "HEAD",
			});
		});

		test("drops a revision's oldScope so the next article is not compared with the revision's parent", () => {
			expect(getStickyParams("/catalog/article", "catalog", "?diff=1&oldScope=commit-p&scope=commit-x")).toEqual({
				diff: "1",
			});
		});
	});

	describe("diff params", () => {
		test("keeps diff and oldScope within the same catalog", () => {
			setSearch({ diff: "1", oldScope: "commit:abc" });
			expect(getStickyParams("/docs/article-b", "docs")).toEqual({ diff: "1", oldScope: "commit:abc" });
		});

		test("drops diff and oldScope when the link leads to another catalog", () => {
			setSearch({ diff: "1", oldScope: "commit:abc", view: "table" });
			expect(getStickyParams("/board/article-b", "docs")).toEqual({ view: "table" });
		});

		test("drops diff and oldScope outside a catalog", () => {
			setSearch({ diff: "1", oldScope: "commit:abc" });
			expect(getStickyParams("/docs/article-b")).toEqual({});
		});

		test("compares catalogs of editor paths with the real parser", () => {
			const { parsePath } = jest.requireActual("@core/RouterPath/RouterPathProvider").default;
			jest.mocked(RouterPathProvider.parsePath).mockImplementation(parsePath);
			try {
				setSearch({ diff: "1", oldScope: "commit:abc" });
				expect(getStickyParams("/gitlab.com/group/docs/master/-/article-b", "docs")).toEqual({
					diff: "1",
					oldScope: "commit:abc",
				});
				expect(getStickyParams("/gitlab.com/group/docs:commit-abc/master/-/article-b", "docs")).toEqual({
					diff: "1",
					oldScope: "commit:abc",
				});
				expect(getStickyParams("/gitlab.com/group/board/master/-/article-b", "docs")).toEqual({});
			} finally {
				jest.mocked(RouterPathProvider.parsePath).mockImplementation((path: string) => ({
					catalogName: path.split("/")[1] ?? "",
				}));
			}
		});
	});
});
