import { Page } from "@ext/enterprise/types/Page";
import { act, renderHook } from "@testing-library/react";
import { useAdminPage } from "../useAdminPage";

const mockEnsureLoaded = jest.fn().mockResolvedValue(undefined);
const mockNavigate = jest.fn();
const mockGuard = { hasChanges: () => true, onSave: jest.fn(), onDiscard: jest.fn() };
let mockLeave: (() => void) | null = null;

jest.mock("@ext/enterprise/model/AdminPageModel", () => ({
	adminPageDescriptors: {
		resources: {
			loader: ({ ensureLoaded }: { ensureLoaded: (tab: string) => Promise<void> }) => ensureLoaded("resources"),
		},
	},
}));
jest.mock("@ext/enterprise/components/admin/contexts/SettingsContext", () => ({
	useSettings: () => ({ settings: {}, globalError: null, reloadGlobal: jest.fn(), ensureLoaded: mockEnsureLoaded }),
}));
jest.mock("@ext/enterprise/components/admin/contexts/AdminNavigationContext", () => ({
	useAdminNavigation: () => ({ page: "workspace", pageParams: undefined, navigate: mockNavigate }),
}));
jest.mock("@ext/enterprise/components/admin/contexts/GuardProvider", () => ({
	useGuard: () => ({
		getGuard: () => mockGuard,
		showUnsavedChangesModal: (_guard: unknown, onLeave: () => void) => {
			mockLeave = onLeave;
		},
	}),
}));

describe("useAdminPage", () => {
	beforeEach(() => {
		jest.clearAllMocks();
		mockLeave = null;
	});

	it("loads the next page's data when the user leaves through the unsaved-changes dialog", async () => {
		const { result } = renderHook(() => useAdminPage());
		await act(() => result.current.tryNavigate(Page.RESOURCES));
		expect(mockNavigate).not.toHaveBeenCalled();

		act(() => mockLeave?.());

		expect(mockNavigate).toHaveBeenCalledWith(Page.RESOURCES, undefined);
		expect(mockEnsureLoaded).toHaveBeenCalledWith("resources");
	});
});
