import CardError from "@components/HomePage/CardParts/CardError";
import CloneRetryButton from "@components/HomePage/CardParts/CloneRetryButton";
import CardView from "@components/HomePage/CardView";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import type SourceData from "@ext/storage/logic/SourceDataProvider/model/SourceData";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import { fireEvent, render } from "@testing-library/react";
import type { ReactNode } from "react";

const mockStartClone = jest.fn();
const mockUseStorage = jest.fn<SourceData | null, [string?]>();
const mockCloneProps: { current: unknown } = { current: undefined };
let mockCanCloneAgain = true;

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@core-ui/hooks/usePlatform", () => ({
	usePlatform: () => ({ isStatic: false, isDocportal: false }),
}));
jest.mock("@components/HomePage/CardParts/CardActions", () => () => null);
jest.mock("@components/HomePage/CardParts/CardNotLoadedActions", () => () => null);
jest.mock("@components/HomePage/CardParts/CardDashedBorder", () => () => null);
jest.mock("@components/HomePage/CardParts/CardLogo", () => ({ CardLogo: () => null }));
jest.mock("@ui-kit/Tooltip", () => {
	const Passthrough = ({ children }: { children: ReactNode }) => <>{children}</>;
	return {
		OverflowTooltip: ({ children }: { children: ReactNode }) => <span>{children}</span>,
		Tooltip: Passthrough,
		TooltipTrigger: Passthrough,
		TooltipContent: () => null,
	};
});
jest.mock("@ui-kit/Button", () => ({
	ProgressIconButton: ({ icon, size: _size, ...props }: { icon: string; size: string }) => (
		<button data-icon={icon} type="button" {...props} />
	),
	ProgressRetryIconButton: ({ size: _size, ...props }: { size: string }) => (
		<button data-icon="rotate-cw" type="button" {...props} />
	),
}));
jest.mock("@ext/storage/logic/utils/useStorage", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (sourceName?: string) => mockUseStorage(sourceName),
}));
jest.mock("@ext/git/actions/Clone/logic/useCloneRepo", () => ({
	useCloneRepo: (props: unknown) => {
		mockCloneProps.current = props;
		return { startClone: mockStartClone };
	},
}));
jest.mock("@components/HomePage/CardParts/useCanManageClone", () => ({
	useCanCloneAgain: () => mockCanCloneAgain,
}));

const link = {
	name: "test",
	title: "Test",
	pathname: "/gitlab.com/gramax/test/master",
} as CatalogLink;

/** The pathname of a catalog with no remote: the state a failed clone leaves, its `.git` deleted. */
const localPathname = "-/-/-/-/test";

/** A card left by a failed clone: no remote in the pathname, the clone's arguments instead. */
const failedCloneLink = {
	...link,
	pathname: localPathname,
	cloneArgs: {
		url: "https://gitlab.com/gramax/test",
		sourceName: "gitlab.com",
		branch: "master",
		isBare: false,
		skipLfsPull: true,
	},
} as CatalogLink;

const connectedSource: SourceData = {
	sourceType: SourceType.gitLab,
	userName: "tester",
	userEmail: "tester@example.com",
};

const renderErrorCard = (
	onRemove: () => void,
	cardLink: CatalogLink = link,
	onRetryStarted: () => void = jest.fn(),
	onShowError: () => void = jest.fn(),
) =>
	render(
		<CardView
			footer={
				<CardError
					onRemove={onRemove}
					retry={<CloneRetryButton link={cardLink} onStarted={onRetryStarted} />}
				/>
			}
			link={cardLink}
			onCardClick={jest.fn()}
			onErrorClick={onShowError}
			state="clone-error"
		/>,
	);

const icons = (container: HTMLElement) =>
	Array.from(container.querySelectorAll("button")).map((button) => button.getAttribute("data-icon"));

const button = (container: HTMLElement, icon: string) => container.querySelector(`[data-icon="${icon}"]`);

describe("CardError", () => {
	beforeEach(() => {
		jest.clearAllMocks();
		mockCloneProps.current = undefined;
		mockCanCloneAgain = true;
		mockUseStorage.mockReturnValue(connectedSource);
	});

	test("the delete icon removes the failed clone once and does not reach the card's own handler", () => {
		const onRemove = jest.fn();
		const onShowError = jest.fn();
		const { container } = renderErrorCard(onRemove, link, jest.fn(), onShowError);

		fireEvent.click(button(container, "x"));

		expect(onRemove).toHaveBeenCalledTimes(1);
		expect(onShowError).not.toHaveBeenCalled();
	});

	test("a click on the card itself shows the error and keeps the card", () => {
		const onRemove = jest.fn();
		const onShowError = jest.fn();
		const { container } = renderErrorCard(onRemove, link, jest.fn(), onShowError);

		fireEvent.click(container.querySelector('[data-card="true"]'));

		expect(onShowError).toHaveBeenCalledTimes(1);
		expect(onRemove).not.toHaveBeenCalled();
	});

	test("has no retry when the storage the catalog came from is not connected", () => {
		mockUseStorage.mockReturnValue(null);

		const { container } = renderErrorCard(jest.fn());

		expect(icons(container)).toEqual(["x"]);
	});

	test("has no retry when the server would refuse the clone done again", () => {
		mockCanCloneAgain = false;

		const { container } = renderErrorCard(jest.fn());

		expect(icons(container)).toEqual(["x"]);
	});

	test("has no retry when the pathname names no remote", () => {
		const { container } = renderErrorCard(jest.fn(), { ...link, pathname: localPathname } as CatalogLink);

		expect(icons(container)).toEqual(["x"]);
	});

	test("renders the retry right before the cross", () => {
		const { container } = renderErrorCard(jest.fn());

		expect(container.querySelector('[data-qa="clone-retry"]')).not.toBeNull();
		expect(icons(container)).toEqual(["rotate-cw", "x"]);
	});

	test("the retry re-runs the clone with the original arguments and does not drop the failed one", () => {
		const onErrorClick = jest.fn();
		const { container } = renderErrorCard(onErrorClick);

		fireEvent.click(button(container, "rotate-cw"));

		expect(onErrorClick).not.toHaveBeenCalled();
		expect(mockStartClone).toHaveBeenCalledTimes(1);
		expect(mockCloneProps.current).toMatchObject({
			deleteIfExists: true,
			redirectOnClone: link.pathname,
			skipCheck: true,
			storageData: { name: "test", url: "gitlab.com/gramax/test" },
		});
	});

	describe("of a clone that failed, whose pathname holds no remote", () => {
		test("offers the retry through the storage the clone went through", () => {
			const { container } = renderErrorCard(jest.fn(), failedCloneLink);

			expect(icons(container)).toEqual(["rotate-cw", "x"]);
			expect(mockUseStorage).toHaveBeenCalledWith("gitlab.com");
		});

		test("re-runs the clone with the arguments it was started with, finishing where the user is", () => {
			const { container } = renderErrorCard(jest.fn(), failedCloneLink);

			fireEvent.click(button(container, "rotate-cw"));

			expect(mockStartClone).toHaveBeenCalledTimes(1);
			expect(mockCloneProps.current).toMatchObject({
				branch: "master",
				deleteIfExists: true,
				isBare: false,
				redirectOnClone: undefined,
				skipCheck: true,
				skipLfsPull: true,
				storageData: { name: "test", url: "https://gitlab.com/gramax/test" },
			});
		});

		test("hands the card a clone to follow once the retry has started one", () => {
			// The app installs it at boot; the retry refreshes the page through it.
			Object.assign(globalThis, { refreshPage: jest.fn() });
			const onRetryStarted = jest.fn();
			renderErrorCard(jest.fn(), failedCloneLink, onRetryStarted);

			(mockCloneProps.current as { onStart: () => void }).onStart();

			expect(onRetryStarted).toHaveBeenCalledTimes(1);
		});
	});
});
