import { render } from "@testing-library/react";
import { MergeRequestButton } from "./MergeRequestButton";

const mockCatalogProps: { name: string } = { name: "catalog" };
const mockPanelState = { isOpen: false, toggle: jest.fn() };
const mockMergeRequestState: { mergeRequest: object | null; isDraft: boolean } = {
	mergeRequest: { targetBranchRef: "master" },
	isDraft: false,
};

jest.mock("@core-ui/ContextServices/Workspace", () =>
	Object.defineProperty({ default: { current: () => ({ path: "/workspace" }) } }, "__esModule", { value: true }),
);
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: { data: typeof mockCatalogProps }) => unknown) =>
		selector({ data: mockCatalogProps }),
}));
jest.mock("@ext/security/logic/Permission/components/PermissionService", () =>
	Object.defineProperty({ default: { useCheckPermission: () => true } }, "__esModule", { value: true }),
);
jest.mock("@ui-kit/FloatingPanel", () => ({
	usePanelToggle: () => mockPanelState,
}));
jest.mock("@ext/git/core/GitMergeRequest/logic/store/MergeRequestStore", () => ({
	useMergeRequestStore: (selector: (state: typeof mockMergeRequestState) => unknown) =>
		selector(mockMergeRequestState),
}));
jest.mock("@ext/git/core/GitMergeRequest/logic/getMrStatus", () =>
	Object.defineProperty({ default: () => "in-progress" }, "__esModule", { value: true }),
);
jest.mock("@ext/localization/locale/translate", () =>
	Object.defineProperty({ default: (key: string) => key }, "__esModule", { value: true }),
);
jest.mock("@ui-kit/GlassToolbar", () => ({
	GlassToolbar: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
	GlassToolbarIcon: ({ icon }: { icon: string }) => <svg data-icon={icon} />,
	GlassToolbarToggleButton: ({
		active,
		disabled,
		disabledReason,
		tooltipText,
		onClick,
		children,
	}: {
		active?: boolean;
		disabled?: boolean;
		disabledReason?: string;
		tooltipText?: string;
		onClick?: () => void;
		children?: React.ReactNode;
	}) => (
		<button
			data-active={String(Boolean(active))}
			data-disabled-reason={disabledReason}
			data-tooltip-text={tooltipText}
			disabled={disabled}
			onClick={onClick}
			type="button"
		>
			{children}
		</button>
	),
}));
jest.mock("@ui-kit/Indicator", () => ({
	Indicator: ({ className }: { className?: string }) => <span className={className} data-testid="mr-indicator" />,
}));

const OLD = "a".repeat(40);
const NEW = "b".repeat(40);

describe("MergeRequestButton", () => {
	beforeEach(() => {
		mockCatalogProps.name = "catalog";
		mockPanelState.isOpen = false;
		mockPanelState.toggle.mockClear();
		mockMergeRequestState.mergeRequest = { targetBranchRef: "master" };
	});

	it("stays enabled on the live catalog", () => {
		const { getByRole, getByTestId } = render(<MergeRequestButton />);
		const button = getByRole("button");

		expect(button.hasAttribute("disabled")).toBe(false);
		expect(button.getAttribute("data-disabled-reason")).toBeNull();
		expect(getByTestId("mr-indicator").className).not.toContain("opacity-50");
	});

	it("disables the button with a revision reason when viewing a commit revision", () => {
		mockCatalogProps.name = "catalog:commit-abc123def456";
		mockPanelState.isOpen = true;
		const { getByRole, getByTestId } = render(<MergeRequestButton />);
		const button = getByRole("button");

		expect(button.hasAttribute("disabled")).toBe(true);
		expect(button.getAttribute("data-active")).toBe("false");
		expect(button.getAttribute("data-disabled-reason")).toBe("git.merge-requests.error.at-revision");
		expect(getByTestId("mr-indicator").className).toContain("opacity-50");
	});

	it("disables the button when viewing a compare revision", () => {
		mockCatalogProps.name = `catalog:dif-${OLD}-${NEW}`;
		const { getByRole } = render(<MergeRequestButton />);
		const button = getByRole("button");

		expect(button.hasAttribute("disabled")).toBe(true);
		expect(button.getAttribute("data-disabled-reason")).toBe("git.merge-requests.error.at-revision");
	});
});
