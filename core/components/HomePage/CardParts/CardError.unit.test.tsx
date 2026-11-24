import CardError from "@components/HomePage/CardParts/CardError";
import CardView from "@components/HomePage/CardView";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@core-ui/hooks/usePlatform", () => ({
	usePlatform: () => ({ isNext: false, isStatic: false, isDocportal: false }),
}));
jest.mock("@components/HomePage/CardParts/CardActions", () => () => null);
jest.mock("@components/HomePage/CardParts/CardNotLoadedActions", () => () => null);
jest.mock("@components/HomePage/CardParts/CardDashedBorder", () => () => null);
jest.mock("@components/HomePage/CardParts/CardLogo", () => ({ CardLogo: () => null }));
jest.mock("@ui-kit/Tooltip", () => ({
	OverflowTooltip: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));
jest.mock("@ui-kit/Button", () => ({
	ProgressIconButton: ({ onClick }: { onClick: (event: unknown) => void }) => (
		<button data-testid="delete-clone-error" onClick={onClick} type="button" />
	),
}));

const link = { name: "broken-clone", title: "Broken clone" } as CatalogLink;

const renderErrorCard = (onErrorClick: () => void) =>
	render(
		<CardView
			footer={<CardError onRemove={onErrorClick} />}
			link={link}
			onCardClick={jest.fn()}
			onErrorClick={onErrorClick}
			state="clone-error"
		/>,
	);

describe("CardError", () => {
	beforeEach(() => {
		jest.clearAllMocks();
	});

	test("the delete icon runs the removal once and does not reach the card's own error handler a second time", () => {
		const onErrorClick = jest.fn();
		renderErrorCard(onErrorClick);

		fireEvent.click(screen.getByTestId("delete-clone-error"));

		expect(onErrorClick).toHaveBeenCalledTimes(1);
	});

	test("a click on the card itself still runs the card's error handler", () => {
		const onErrorClick = jest.fn();
		const { container } = renderErrorCard(onErrorClick);

		fireEvent.click(container.querySelector('[data-card="true"]'));

		expect(onErrorClick).toHaveBeenCalledTimes(1);
	});
});
