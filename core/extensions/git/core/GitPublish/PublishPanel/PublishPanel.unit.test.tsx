let mockCatalogName = "catalog-a:master";
const mockSetIsOpen = jest.fn();
const mockContentMount = jest.fn();

jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: { data: { name: string } }) => unknown) =>
		selector({ data: { name: mockCatalogName } }),
}));
jest.mock("@ext/errorHandlers/hooks/useIsOffline", () => () => false);
jest.mock("@ext/git/core/Diff/components/Changes/DiffExtendedModeToggle", () => () => null);
jest.mock("@ext/git/core/GitPublish/useRevivedPublish", () => () => undefined);
jest.mock("@ext/localization/locale/translate", () => (key: string) => key);
jest.mock("@ui-kit/FloatingPanel", () => ({
	FloatingPanel: ({ children }: { children: React.ReactNode }) => children,
	useFloatingPanelStore: {
		getState: () => ({ setIsOpen: mockSetIsOpen }),
	},
}));
jest.mock("@ui-kit/Providers", () => ({
	ComponentVariantProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("./PublishPanelContent", () => {
	const { useEffect } = require("react");
	return {
		PublishPanelContent: () => {
			useEffect(() => {
				mockContentMount();
			}, []);
			return null;
		},
	};
});

import { render } from "@testing-library/react";
import { PUBLISH_PANEL_ID } from "./constants";
import { PublishPanel } from "./PublishPanel";

describe("PublishPanel", () => {
	beforeEach(() => {
		mockCatalogName = "catalog-a:master";
		jest.clearAllMocks();
	});

	it("keeps the panel open and content mounted when the catalog stays the same", () => {
		const view = render(<PublishPanel />);
		expect(mockContentMount).toHaveBeenCalledTimes(1);

		mockCatalogName = "catalog-a:feature";
		view.rerender(<PublishPanel />);

		expect(mockSetIsOpen).not.toHaveBeenCalled();
		expect(mockContentMount).toHaveBeenCalledTimes(1);
	});

	it("closes the panel and remounts its content when switching to another catalog", () => {
		const view = render(<PublishPanel />);
		expect(mockContentMount).toHaveBeenCalledTimes(1);

		mockCatalogName = "catalog-b:master";
		view.rerender(<PublishPanel />);

		expect(mockSetIsOpen).toHaveBeenCalledWith(PUBLISH_PANEL_ID, false);
		expect(mockContentMount).toHaveBeenCalledTimes(2);
	});

	it("closes the panel on unmount", () => {
		const view = render(<PublishPanel />);
		view.unmount();

		expect(mockSetIsOpen).toHaveBeenCalledWith(PUBLISH_PANEL_ID, false);
	});
});
