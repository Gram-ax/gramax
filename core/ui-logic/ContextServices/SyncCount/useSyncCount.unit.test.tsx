import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import { renderHook } from "@testing-library/react";
import type { CatalogSyncValues } from "./GlobalSyncCount";
import { useSyncCount } from "./useSyncCount";

const mockSyncCounts: CatalogSyncValues = {};

jest.mock("./GlobalSyncCount", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { context: () => ({ syncCounts: mockSyncCounts, updateSyncCount: jest.fn(), isLoading: false }) },
}));
jest.mock("@ext/storage/logic/utils/useStorage", () => ({ useIsRepoOk: () => true }));
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: (key: string) => key,
}));

describe("Sync count of a broken catalog", () => {
	test("shows the broken repository on its card without writing it into the shared counts", () => {
		mockSyncCounts.docs = { pull: 0, push: 0, changed: 2, hasChanges: true };

		const { result } = renderHook(() => useSyncCount({ name: "docs", status: "broken" } as CatalogLink));

		expect(result.current.syncCount).toEqual({
			pull: 0,
			push: 0,
			changed: 2,
			hasChanges: true,
			errorMessage: "git.error.broken.tooltip",
		});
		expect(mockSyncCounts.docs.errorMessage).toBeUndefined();
	});
});
