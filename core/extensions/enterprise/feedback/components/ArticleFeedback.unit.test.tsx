import { render, screen } from "@testing-library/react";
import { ArticleFeedback } from "./ArticleFeedback";

let mockEnterprise: { gesUrl?: string; modules?: { feedback?: boolean } } | undefined;
let mockCatalog: { resolvedVersion?: unknown; portal?: unknown };

jest.mock("@core-ui/ContextServices/Workspace", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { current: () => ({ enterprise: mockEnterprise }) },
}));
let mockArticlePath = "docs/a.md";
let mockMounts = 0;
jest.mock("@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider", () => ({
	useArticlePropsStore: (select: (state: { data: unknown }) => unknown) =>
		select({ data: { ref: { path: mockArticlePath } } }),
}));
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (select: (state: { data: unknown }) => unknown) => select({ data: mockCatalog }),
}));
jest.mock("./RatingRow", () => ({ RatingRow: () => <div>rating</div> }));
let mockDiscussionBroken = false;
jest.mock("./discussion/ArticleDiscussion", () => ({
	ArticleDiscussion: ({ rating }: { rating: React.ReactNode }) => {
		if (mockDiscussionBroken) throw new Error("cannot draw");
		jest.requireActual<typeof import("react")>("react").useEffect(() => {
			mockMounts++;
		}, []);
		return <div data-testid="discussion">{rating}</div>;
	},
}));

beforeEach(() => {
	mockDiscussionBroken = false;
	mockArticlePath = "docs/a.md";
	mockMounts = 0;
	mockEnterprise = { gesUrl: "https://ges", modules: { feedback: true } };
	mockCatalog = {};
});

describe("ArticleFeedback", () => {
	test("hands the rating to the discussion, which puts it into its heading", () => {
		render(<ArticleFeedback />);

		expect(screen.getByTestId("discussion").textContent).toBe("rating");
	});

	test("keeps the rating on the page when the discussion cannot be drawn", () => {
		mockDiscussionBroken = true;
		jest.spyOn(console, "error").mockImplementation(() => undefined);

		render(<ArticleFeedback />);

		expect(screen.getByText("rating")).toBeTruthy();
		expect(screen.queryByTestId("discussion")).toBeNull();
	});

	test("gives the discussion no rating when the rating is off", () => {
		mockCatalog = { portal: { rating: false } };

		render(<ArticleFeedback />);

		expect(screen.queryByText("rating")).toBeNull();
		expect(screen.getByTestId("discussion")).toBeTruthy();
	});

	test("keeps the rating when the catalog turns the comments off", () => {
		mockCatalog = { portal: { comments: false } };

		render(<ArticleFeedback />);

		expect(screen.getByText("rating")).toBeTruthy();
		expect(screen.queryByTestId("discussion")).toBeNull();
	});

	test.each([
		["no GES", { modules: { feedback: true } }, {}],
		["the module off", { gesUrl: "https://ges", modules: { feedback: false } }, {}],
		["a version page", { gesUrl: "https://ges", modules: { feedback: true } }, { resolvedVersion: { name: "v1" } }],
		[
			"both switches off",
			{ gesUrl: "https://ges", modules: { feedback: true } },
			{ portal: { rating: false, comments: false } },
		],
	])("draws nothing with %s", (_, enterprise, catalog) => {
		mockEnterprise = enterprise;
		mockCatalog = catalog;

		expect(render(<ArticleFeedback />).container.innerHTML).toBe("");
	});

	test("starts the discussion over for another article and keeps it for the same one", () => {
		const { rerender } = render(<ArticleFeedback />);

		rerender(<ArticleFeedback />);
		expect(mockMounts).toBe(1);

		mockArticlePath = "docs/b.md";
		rerender(<ArticleFeedback />);
		expect(mockMounts).toBe(2);
		expect(screen.getAllByTestId("discussion")).toHaveLength(1);
	});

	test("is not printed", () => {
		const { container } = render(<ArticleFeedback />);

		expect((container.firstChild as HTMLElement).className).toContain("print:hidden");
	});
});
