import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import MobileNavigationBottom from "../MobileNavigationBottom";
import LeftNavigationBottom from "./LeftNavigationBottom";

let mockIsStorageConnected = true;
let mockRepositoryError: Error | null = null;

jest.mock("@core-ui/hooks/usePlatform", () => ({ usePlatform: () => ({ isDocportal: true }) }));
jest.mock("@ext/errorHandlers/hooks/useIsOffline", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => false,
}));
jest.mock("@ext/storage/logic/utils/useStorage", () => ({
	useIsStorageConnected: () => mockIsStorageConnected,
}));
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: { data: { repositoryError: Error | null } }) => unknown) =>
		selector({ data: { repositoryError: mockRepositoryError } }),
}));
jest.mock("@ext/git/core/GitPublish/usePublishDisabledReason", () => ({
	usePublishDisabledReason: () => undefined,
}));
jest.mock("@ext/git/actions/Sync/components/Sync", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => "sync-control",
}));
jest.mock("@ext/git/actions/RepositoryBroken", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => "repository-broken",
}));
jest.mock("./ConnectStorageToolbar", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => "connect-storage",
}));
jest.mock("./OfflineButton", () => ({ OfflineButton: () => "offline-button" }));
jest.mock("./PublishButton", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => "publish-button",
}));
jest.mock("@components/Layouts/CatalogLayout/RightNavigation/BranchButton", () => ({
	BranchButton: () => "branch-button",
}));
jest.mock("@components/Layouts/CatalogLayout/RightNavigation/HistoryButton", () => ({
	HistoryButton: () => "history-button",
}));
jest.mock("@ui-kit/GlassToolbar", () => ({
	GlassToolbar: ({ children }: { children: ReactNode }) => <div>{children}</div>,
	GlassToolbarButton: ({ children }: { children: ReactNode }) => <button type="button">{children}</button>,
	GlassToolbarIcon: () => null,
	GlassToolbarSeparator: () => null,
}));

describe("LeftNavigationBottom and MobileNavigationBottom in syncOnly mode", () => {
	beforeEach(() => {
		mockIsStorageConnected = true;
		mockRepositoryError = null;
	});

	test("LeftNavigationBottom renders only Sync when storage is connected and healthy", () => {
		const { container } = render(<LeftNavigationBottom syncOnly />);

		expect(container.textContent).toBe("sync-control");
	});

	test("LeftNavigationBottom renders nothing in syncOnly mode when storage is disconnected or repository is broken", () => {
		mockIsStorageConnected = false;
		expect(render(<LeftNavigationBottom syncOnly />).container.childElementCount).toBe(0);

		mockIsStorageConnected = true;
		mockRepositoryError = new Error("broken");
		expect(render(<LeftNavigationBottom syncOnly />).container.childElementCount).toBe(0);
	});

	test("MobileNavigationBottom renders only Sync without BranchButton in syncOnly mode", () => {
		const { container } = render(<MobileNavigationBottom closeNavigation={jest.fn()} syncOnly />);

		expect(container.textContent).toBe("sync-control");
		expect(container.textContent).not.toContain("branch-button");
	});

	test("MobileNavigationBottom renders nothing in syncOnly mode when storage is disconnected or repository is broken", () => {
		mockIsStorageConnected = false;
		expect(
			render(<MobileNavigationBottom closeNavigation={jest.fn()} syncOnly />).container.childElementCount,
		).toBe(0);

		mockIsStorageConnected = true;
		mockRepositoryError = new Error("broken");
		expect(
			render(<MobileNavigationBottom closeNavigation={jest.fn()} syncOnly />).container.childElementCount,
		).toBe(0);
	});
});
