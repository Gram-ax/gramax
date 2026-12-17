import type { OperationState } from "@core/Operations/Operation";
import CatalogNotLoadedDialog from "@ext/enterprise/notifications/center/components/CatalogNotLoadedDialog";
import { takePendingOpen, usePendingNotificationOpen } from "@ext/enterprise/notifications/center/logic/pendingOpen";
import { useNotificationCenterStore } from "@ext/enterprise/notifications/center/stores/NotificationCenterStore";
import type { NotificationItem } from "@ext/enterprise/notifications/center/types";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import ErrorType from "@ext/errorHandlers/model/ErrorTypes";
import type { UseCloneRepoProps } from "@ext/git/actions/Clone/logic/useCloneRepo";
import { act, fireEvent, render, screen } from "@testing-library/react";

const mockStart = jest.fn();
const mockStop = jest.fn();
const mockFind = jest.fn();
let mockOperation: Pick<OperationState, "id" | "status" | "cancellable" | "error"> | null;
let mockOnError: UseCloneRepoProps["onError"];
const mockSource = { sourceType: "GitLab", domain: "demo.gram.ax" };
let mockSources: (typeof mockSource)[];
jest.mock("@core-ui/ContextServices/Workspace", () => ({
	current: () => ({ path: "workspace", enterprise: { gesUrl: "https://demo.gram.ax" } }),
}));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	value: { conf: { isReadOnly: false, enterpriseCloud: {} } },
}));
jest.mock("@core-ui/ContextServices/SourceDataService", () => ({
	get value() {
		return mockSources;
	},
}));
jest.mock("@core-ui/hooks/usePlatform", () => ({ usePlatform: () => ({ isWeb: true }) }));
jest.mock("@core-ui/hooks/useApi", () => ({ useApi: () => ({ call: mockStop }) }));
jest.mock("@core-ui/Operations/useOperation", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => mockOperation,
	useOperationsStore: () => ({ find: mockFind }),
}));
jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({ notify: jest.fn() }));
jest.mock("@ext/git/actions/Clone/logic/useCloneRepo", () => ({
	useCloneRepo: ({ onError }: UseCloneRepoProps) => {
		mockOnError = onError;
		return { startClone: mockStart };
	},
}));
jest.mock(
	"@ext/storage/components/SelectStorageDataForm",
	() =>
		({ onClose, onSubmit }: { onClose: () => void; onSubmit: (repo: { name: string; group: string }) => void }) => (
			<div>
				Manual catalog loading
				<button onClick={onClose} type="button">
					Cancel manual clone
				</button>
				<button onClick={() => onSubmit({ group: "bank", name: "procedures" })} type="button">
					Start manual clone
				</button>
			</div>
		),
);
jest.unmock("ics-ui-kit/components/dialog");
jest.unmock("ics-ui-kit/components/alert-dialog");

const item: NotificationItem = {
	id: 1,
	type: "article.changed",
	category: "content",
	title: "Procedure",
	resourceId: "bank/procedures",
	branch: "release/docs",
	path: "procedure.md",
	objectsCount: 1,
	reason: "catalog_subscription",
	moreReasons: [],
	requirement: "read",
	unread: true,
	createdAt: "2026-11-19T10:00:00Z",
};

const Host = () => {
	const value = useNotificationCenterStore((state) => state.catalogNotLoaded);
	return value ? (
		<CatalogNotLoadedDialog
			onClose={() => useNotificationCenterStore.getState().setCatalogNotLoaded(null)}
			value={value}
		/>
	) : null;
};

describe("loading a catalog from a notification", () => {
	beforeEach(() => {
		mockStart.mockReset();
		mockSources = [mockSource];
		mockStop.mockReset();
		mockFind.mockReset();
		mockOperation = null;
		jest.mocked(ErrorConfirmService.notify).mockClear();
		sessionStorage.clear();
		usePendingNotificationOpen.setState({ value: null });
		useNotificationCenterStore.setState({
			...useNotificationCenterStore.getInitialState(),
			catalogNotLoaded: { item, catalogName: "procedures" },
		});
	});

	test("the dialog stays visible with a spinner until the catalog opens", () => {
		mockStart.mockReturnValue(true);
		render(<Host />);
		fireEvent.click(screen.getByRole("button", { name: "Load and open" }));
		expect(mockStart).toHaveBeenCalledTimes(1);
		expect(screen.getByRole("alertdialog", { name: "Loading the catalog…" })).toBeTruthy();
		expect(screen.getByText(/The article will open automatically/)).toBeTruthy();
		expect(screen.getByRole("button", { name: "Loading the catalog…" }).hasAttribute("disabled")).toBe(true);
		fireEvent.click(screen.getByRole("button", { name: "Loading the catalog…" }));
		expect(mockStart).toHaveBeenCalledTimes(1);
		fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
		expect(screen.getByRole("alertdialog")).toBeTruthy();
		expect(usePendingNotificationOpen.getState().value).toEqual({ catalogName: "procedures", item });
	});

	test("a clone can be cancelled once the operation allows it", () => {
		mockStart.mockReturnValue(true);
		const view = render(<Host />);
		fireEvent.click(screen.getByRole("button", { name: "Load and open" }));
		mockOperation = { id: "clone-1", status: "running", cancellable: true, error: null };
		view.rerender(<Host />);
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(mockStop).toHaveBeenCalledTimes(1);
		expect(usePendingNotificationOpen.getState().value).not.toBeNull();
		mockOperation = { ...mockOperation, status: "cancelled", cancellable: false };
		view.rerender(<Host />);
		expect(screen.queryByRole("alertdialog")).toBeNull();
		expect(usePendingNotificationOpen.getState().value).toBeNull();
	});

	test("a failed clone exits loading and shows the error", () => {
		mockStart.mockReturnValue(true);
		const view = render(<Host />);
		fireEvent.click(screen.getByRole("button", { name: "Load and open" }));
		mockOperation = {
			id: "clone-1",
			status: "error",
			cancellable: false,
			error: {
				message: "Cannot load the catalog",
				cause: null,
				props: {},
				isWarning: false,
				type: ErrorType.Default,
			},
		};
		view.rerender(<Host />);
		expect(screen.getByRole("button", { name: "Load and open" })).toBeTruthy();
		expect(ErrorConfirmService.notify).toHaveBeenCalledTimes(1);
		expect(usePendingNotificationOpen.getState().value).toBeNull();
	});

	test("a failed clone start restores the confirmation", () => {
		mockStart.mockReturnValue(true);
		render(<Host />);
		fireEvent.click(screen.getByRole("button", { name: "Load and open" }));
		act(() => mockOnError(new Error("clone failed")));
		expect(screen.getByRole("button", { name: "Load and open" })).toBeTruthy();
		expect(usePendingNotificationOpen.getState().value).toBeNull();
	});

	test("a previous cancelled clone does not dismiss a new attempt", () => {
		mockOperation = { id: "old", status: "cancelled", cancellable: false, error: null };
		mockFind.mockReturnValue(mockOperation);
		mockStart.mockReturnValue(true);
		render(<Host />);
		fireEvent.click(screen.getByRole("button", { name: "Load and open" }));
		expect(screen.getByRole("alertdialog", { name: "Loading the catalog…" })).toBeTruthy();
		expect(usePendingNotificationOpen.getState().value).not.toBeNull();
	});

	test("cancelling the manual form clears the pending navigation and the same notification can open again", () => {
		mockSources = [];
		render(<Host />);
		fireEvent.click(screen.getByRole("button", { name: "Load and open" }));
		expect(screen.getByText("Manual catalog loading")).toBeTruthy();
		expect(screen.queryByRole("alertdialog")).toBeNull();
		expect(useNotificationCenterStore.getState().catalogNotLoaded).not.toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "Cancel manual clone" }));
		expect(useNotificationCenterStore.getState().catalogNotLoaded).toBeNull();
		expect(takePendingOpen("procedures")).toBeNull();
		act(() => useNotificationCenterStore.getState().setCatalogNotLoaded({ item, catalogName: "procedures" }));
		fireEvent.click(screen.getByRole("button", { name: "Load and open" }));
		expect(screen.getByRole("button", { name: "Start manual clone" })).toBeTruthy();
	});

	test("submitting the manual form starts the notification branch and shows progress until navigation", async () => {
		mockSources = [];
		mockStart.mockResolvedValue({ alreadyExist: false });
		render(<Host />);
		fireEvent.click(screen.getByRole("button", { name: "Load and open" }));
		fireEvent.click(screen.getByRole("button", { name: "Start manual clone" }));
		expect(await screen.findByRole("alertdialog", { name: "Loading the catalog…" })).toBeTruthy();
		expect(mockStart).toHaveBeenCalledWith(expect.objectContaining({ branch: "release/docs" }));
		expect(usePendingNotificationOpen.getState().value).toEqual({ catalogName: "procedures", item });
	});

	test.each(["cancel", "escape"])("%s closes the confirmation without starting a clone", (action) => {
		render(<Host />);
		if (action === "cancel") fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		else fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
		expect(mockStart).not.toHaveBeenCalled();
		expect(useNotificationCenterStore.getState().catalogNotLoaded).toBeNull();
		expect(takePendingOpen("procedures")).toBeNull();
	});
});
