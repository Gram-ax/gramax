import { render, screen } from "@testing-library/react";
import { createElement } from "react";
import FolderPage from "./FolderPage";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("./FolderCardsGrid", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => null,
}));

describe("FolderPage", () => {
	test("names only the opened folder, without the home page and its section", () => {
		render(
			createElement(FolderPage, {
				title: "Прочее",
				onBack: () => {},
				items: [],
				linkByName: {},
				setIsAnyCardLoading: () => {},
			}),
		);

		expect(screen.getByText("Прочее")).toBeTruthy();
		expect(screen.queryByText("home")).toBeNull();
		expect(screen.queryByText("Gramax")).toBeNull();
	});
});
