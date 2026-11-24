/** biome-ignore-all lint/style/useNamingConvention: Jest ES module mock marker */
import { renderHook, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import ArticleConflictProvider from "./ArticleConflictProvider";
import { useArticleConflict } from "./articleConflictContext";

const mockCall = jest.fn();
const mockConf = { isReadOnly: false };

jest.mock("@core-ui/hooks/useApi", () => ({
	useApi: () => ({ call: mockCall, data: null }),
	useApiEvent: () => undefined,
}));
jest.mock("@core-ui/hooks/useWatch", () => ({
	__esModule: true,
	default: (callback: () => void) => callback(),
}));
jest.mock("@core-ui/ContextServices/GitIndexService", () => ({
	__esModule: true,
	default: { hasConflictByPath: () => false },
}));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	__esModule: true,
	default: {
		get value() {
			return { conf: mockConf };
		},
	},
}));
jest.mock("@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider", () => ({
	useArticlePropsStore: (selector: (state: unknown) => unknown) => selector({ data: { ref: { path: "a.md" } } }),
}));

const mount = () =>
	renderHook(() => useArticleConflict(), {
		wrapper: ({ children }: { children: ReactNode }) => createElement(ArticleConflictProvider, null, children),
	});

beforeEach(() => jest.clearAllMocks());

test("asks for the conflict state of an article that can have one", async () => {
	mockConf.isReadOnly = false;

	mount();

	await waitFor(() => expect(mockCall).toHaveBeenCalled());
});

// A built site has no repository behind it, and the command that answers this needs a signed-in user:
// asking anyway ends in "Sign in to do this" over an article nobody can edit.
test("asks nothing of a catalog nobody can edit", async () => {
	mockConf.isReadOnly = true;

	mount();

	await waitFor(() => expect(mockCall).not.toHaveBeenCalled());
});
