import type { ItemLink } from "@ext/navigation/NavigationLinks";
import { render } from "@testing-library/react";
import { useDeleteItem } from "./DeleteArticleTrigger";

const mockCatalog = { supportedLanguages: [] as string[] };

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: () => "web",
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = {};
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});
// What it checks on the server is `removeFiles.int.test.ts`; here only the confirmation text matters.
jest.mock("./UnreadableFilesNote", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => null,
}));
jest.mock("../../../logic/Api/useRouter", () => ({ useRouter: () => ({}) }));
jest.mock("../../../ui-logic/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: { data: typeof mockCatalog }) => unknown) =>
		selector({ data: mockCatalog }),
}));

const intro = { ref: { path: "intro" }, title: "intro", pathname: "/intro" } as ItemLink;

const confirmationText = () => {
	let description: ReturnType<ReturnType<typeof useDeleteItem>["confirmation"]>["description"];
	const Probe = () => {
		description = useDeleteItem(intro).confirmation().description;
		return null;
	};
	render(<Probe />);
	return render(<>{description}</>).container.textContent;
};

describe("useDeleteItem", () => {
	test("в многоязычном каталоге спрашивает подтверждение и предупреждает про другие языки", () => {
		mockCatalog.supportedLanguages = ["ru", "en"];
		expect(confirmationText()).toContain("article.actions.delete.other-languages");
	});

	test("в одноязычном каталоге не упоминает другие языки", () => {
		mockCatalog.supportedLanguages = ["ru"];
		expect(confirmationText()).not.toContain("article.actions.delete.other-languages");
	});
});
