import type { CatalogSyncValue } from "@core-ui/ContextServices/SyncCount/GlobalSyncCount";
import SyncService from "@ext/git/actions/Sync/logic/SyncService";
import { act, render, screen } from "@testing-library/react";
import { useHintsStore } from "@ui-kit/HintPopover";
import Sync from "./Sync";

const mockUpdateSyncCount = jest.fn();
let mockSyncCount: Partial<CatalogSyncValue> | undefined;
let mockAvailable = true;
let mockSourceInvalid = false;

jest.mock("@ext/git/actions/Sync/logic/SyncService", () => {
	const { createEventEmitter } = jest.requireActual("@core/Event/EventEmitter");
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	return { __esModule: true, default: { events: createEventEmitter(), sync: jest.fn() } };
});
jest.mock("@core-ui/ContextServices/SyncCount/useSyncCount", () => ({
	useSyncCount: () => ({ syncCount: mockSyncCount, updateSyncCount: mockUpdateSyncCount, isLoading: false }),
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = {};
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (select: (state: { data: { name: string } }) => unknown) =>
		select({ data: { name: "docs" } }),
}));
jest.mock("@ext/enterprise/utils/useIsEnterprise", () => ({ useIsEnterprise: () => false }));
jest.mock("@ext/git/actions/Sync/components/SyncLayout", () => {
	const { forwardRef } = jest.requireActual("react");
	return {
		// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
		__esModule: true,
		default: forwardRef(({ tooltipHidden }: { tooltipHidden?: boolean }, ref) => (
			<button data-tooltip-hidden={String(!!tooltipHidden)} ref={ref} type="button">
				sync
			</button>
		)),
	};
});
jest.mock("@ext/git/actions/Sync/logic/hooks/useAvailableSync", () => ({
	useAvailableSync: () => ({ available: mockAvailable, isRevision: false }),
}));
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@ext/storage/components/useSourceData", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => ({ isInvalid: mockSourceInvalid }),
}));
jest.mock("@ext/storage/logic/SourceDataProvider/components/useOpenRestoreSourceTokenModal", () => ({
	useOpenRestoreSourceTokenModal: () => jest.fn(),
}));
jest.mock("@ext/storage/logic/SourceDataProvider/components/useOpenStorageNotConnectedModal", () => ({
	useOpenStorageNotConnectedModal: () => jest.fn(),
}));

const countAfterSync = async (before: CatalogSyncValue) => {
	render(<Sync />);
	await act(async () => {
		await SyncService.events.emit("start", {});
		await SyncService.events.emit("finish", {} as never);
	});
	const [update] = mockUpdateSyncCount.mock.calls.at(-1);
	return update(before);
};

describe("Catalog sync button after a sync", () => {
	beforeEach(() => mockUpdateSyncCount.mockClear());

	test("clears what came down and went up, and keeps the edits not yet published", async () => {
		expect(await countAfterSync({ pull: 2, push: 1, changed: 3, hasChanges: true })).toEqual({
			pull: 0,
			push: 0,
			changed: 3,
			hasChanges: true,
		});
	});

	test("leaves a catalog with no edits without changes", async () => {
		expect(await countAfterSync({ pull: 2, push: 1, changed: 0, hasChanges: true })).toEqual({
			pull: 0,
			push: 0,
			changed: 0,
			hasChanges: false,
		});
	});

	test("keeps a catalog kept out of lists out of the workspace count", async () => {
		expect(await countAfterSync({ pull: 1, push: 0, changed: 2, hasChanges: true, unlisted: true })).toEqual({
			pull: 0,
			push: 0,
			changed: 2,
			hasChanges: true,
			unlisted: true,
		});
	});
});

describe("Catalog sync button hint about incoming changes", () => {
	const hint = () => screen.queryByRole("dialog", { name: "git.sync.hint.title" });
	const tooltipHidden = () => screen.getByRole("button", { name: "sync" }).dataset.tooltipHidden;

	beforeEach(() => {
		localStorage.clear();
		useHintsStore.setState({ dismissed: [], closed: [], requested: [] });
		mockSyncCount = { pull: 3, push: 0 };
		mockAvailable = true;
		mockSourceInvalid = false;
	});

	test("shows up when there is something to pull and hides the button tooltip", () => {
		render(<Sync />);

		expect(hint()).not.toBeNull();
		expect(tooltipHidden()).toBe("true");
	});

	test("stays away when there is nothing to pull", () => {
		mockSyncCount = { pull: 0, push: 2 };
		render(<Sync />);

		expect(hint()).toBeNull();
		expect(tooltipHidden()).toBe("false");
	});

	test("stays away while the button is unavailable", () => {
		mockAvailable = false;
		render(<Sync />);

		expect(hint()).toBeNull();
	});

	test("stays away while the storage is not connected", () => {
		mockSourceInvalid = true;
		render(<Sync />);

		expect(hint()).toBeNull();
	});

	test("goes away once a sync starts", async () => {
		render(<Sync />);
		expect(hint()).not.toBeNull();

		await act(async () => {
			await SyncService.events.emit("start", {});
		});

		expect(hint()).toBeNull();
	});
});
