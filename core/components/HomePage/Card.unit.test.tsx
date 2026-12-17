import type { CardState } from "@components/HomePage/CardParts/getCardState";
import type DefaultError from "@ext/errorHandlers/logic/DefaultError";
import type { RemoteProgressPercentage } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import { fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import Card from "./Card";

const mockCancelClone = jest.fn();
const mockRemoveFailedClone = jest.fn();
const mockShowCloneError = jest.fn();
let mockCanManageClone = false;
let mockCanCloneAvailable = false;
let mockCardState: { state: CardState; isCloning: boolean; error: DefaultError | null };

const progress = { type: "started", cancellable: true, percentage: 40 } as unknown as RemoteProgressPercentage;
const error = { message: "clone failed" } as DefaultError;

jest.mock("@core-ui/hooks/usePlatform", () => ({
	usePlatform: () => ({ isDocportal: true, isStatic: false, isWeb: false }),
}));
jest.mock("@core-ui/hooks/useApi", () => ({ useApi: () => ({ call: mockCancelClone }) }));
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@components/HomePage/CardParts/useCanManageClone", () => ({
	useCanManageClone: () => mockCanManageClone,
	useCanCloneAvailable: () => mockCanCloneAvailable,
}));
jest.mock("@components/HomePage/CardParts/useCardState", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => ({
		...mockCardState,
		progress,
		operationId: "clone-operation",
		isCancel: false,
		setIsCancel: jest.fn(),
		markOpening: jest.fn(),
	}),
}));
jest.mock("@components/HomePage/CardParts/CardError", () => {
	const { createElement } = require("react");
	const { ProgressIconButton } = require("@ui-kit/Button");
	return {
		useCardError: () => ({ showError: mockShowCloneError, remove: mockRemoveFailedClone }),
		// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
		__esModule: true,
		default: ({ onRemove }: { onRemove?: () => void }) =>
			createElement(
				"div",
				null,
				createElement("span", null, "git.clone.error.title"),
				onRemove && createElement(ProgressIconButton, { icon: "x", onClick: onRemove, size: "sm" }),
			),
	};
});
jest.mock("@components/HomePage/CardParts/useAvailableCatalogClone", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => ({ start: jest.fn(), fallback: null }),
}));
jest.mock("@components/HomePage/CardParts/useAvailableCatalogLogo", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => undefined,
}));
jest.mock("@components/HomePage/CardParts/useLoadedCatalogLogo", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => undefined,
}));
jest.mock("@components/HomePage/CardParts/CardActions", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => null,
}));
jest.mock("@components/HomePage/CardParts/CardNotLoadedActions", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => null,
}));
jest.mock("@components/HomePage/CardParts/CardBroken", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => require("react").createElement("button", { type: "button" }, "retry or remove"),
}));
jest.mock("@ext/git/actions/Fetch/CatalogFetchNotification", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => null,
}));

const link = { name: "docs", title: "Docs", pathname: "/docs", status: "ready" } as CatalogLink;

// The card itself is a button; these are the controls on it.
const controls = () => screen.queryAllByRole("button").filter((button) => !button.hasAttribute("data-card"));

const renderCard = (state: CardState, canManageClone: boolean) => {
	mockCanManageClone = canManageClone;
	mockCardState = {
		state,
		isCloning: state === "cloning" || state === "space-cloning",
		error: state === "clone-error" ? error : null,
	};
	return render(
		<TooltipProvider>
			<Card
				link={{ ...link, status: state === "clone-failed" ? "clone-failed" : "ready" }}
				name="docs"
				onClick={jest.fn()}
			/>
		</TooltipProvider>,
	);
};

describe("A catalog card on DocPortal", () => {
	beforeEach(() => {
		mockCancelClone.mockClear();
		mockRemoveFailedClone.mockClear();
		mockShowCloneError.mockClear();
		mockCanCloneAvailable = false;
	});

	describe("for a reader, whom the server refuses", () => {
		test("shows the clone's progress without a way to cancel it", () => {
			renderCard("cloning", false);

			expect(controls()).toEqual([]);
		});

		test("shows a catalog whose clone broke without a way to clone it again or remove it", () => {
			renderCard("clone-failed", false);

			expect(screen.getByText("git.clone.error.title")).toBeTruthy();
			expect(controls()).toEqual([]);
		});

		test("shows a catalog of the space without a way to load it", () => {
			renderCard("not-loaded", false);

			expect(controls()).toEqual([]);
		});

		test("shows a failed clone without a way to drop it, and a click on it does nothing", () => {
			const { container } = renderCard("clone-error", false);

			expect(screen.getByText("git.clone.error.title")).toBeTruthy();
			expect(controls()).toEqual([]);
			fireEvent.click(container.querySelector("[data-card]"));
			expect(mockShowCloneError).not.toHaveBeenCalled();
			expect(mockRemoveFailedClone).not.toHaveBeenCalled();
		});
	});

	describe("for someone who configures the catalog", () => {
		test("cancels the clone", () => {
			renderCard("cloning", true);

			fireEvent.click(controls()[0]);

			expect(mockCancelClone).toHaveBeenCalledTimes(1);
		});

		test("loads a catalog of the space when the workspace is theirs to configure", () => {
			mockCanCloneAvailable = true;
			renderCard("not-loaded", true);

			expect(controls().map((button) => button.getAttribute("aria-label"))).toEqual(["catalog.clone"]);
		});

		test("clones a broken catalog again or removes it", () => {
			renderCard("clone-failed", true);

			expect(controls().map((button) => button.textContent)).toEqual(["retry or remove"]);
		});

		test("shows the failed clone's error from its card and keeps the card", () => {
			const { container } = renderCard("clone-error", true);

			fireEvent.click(container.querySelector("[data-card]"));

			expect(mockShowCloneError).toHaveBeenCalledTimes(1);
			expect(mockRemoveFailedClone).not.toHaveBeenCalled();
		});

		test("drops the failed clone from the button in its footer", () => {
			renderCard("clone-error", true);

			expect(controls()).toHaveLength(1);
			fireEvent.click(controls()[0]);

			// The mocked footer does not stop the click as `CardError` does, so the card's own handler is not pinned.
			expect(mockRemoveFailedClone).toHaveBeenCalledTimes(1);
		});
	});
});

describe("A catalog card while it clones", () => {
	test.each<CardState>(["cloning", "space-cloning"])("carries the catalog marker in the %s state", (state) => {
		const { container } = renderCard(state, false);

		expect(container.querySelector('[data-catalog-card="docs"]')).not.toBeNull();
	});
});
