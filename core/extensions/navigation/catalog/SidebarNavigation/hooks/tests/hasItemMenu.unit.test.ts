import { toClientCatalogBehavior } from "@core/FileStructue/Catalog/CatalogBehavior";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import { act } from "@testing-library/react";
import { hasItemMenu, navigationTreeStore } from "../../store/navigationTreeStore";
import { link, resetNavigationTreeStore, seedTree } from "./navigationTreeStoreTestUtils";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

const article = (path: string): ItemLink => ({ ...link(path), type: ItemType.article });
const group = (path: string, items: ItemLink[]): ItemLink => ({ ...link(path, items), type: ItemType.category });

const fragments = group("fragments", [article("fragments/a")]);

const behave = (limitedActions: boolean) =>
	act(() =>
		navigationTreeStore
			.getState()
			.setCatalogBehavior(
				toClientCatalogBehavior({ readOnlyTopCategories: true, noRootArticles: true, limitedActions }),
			),
	);

const hasMenu = (itemLink: ItemLink) => hasItemMenu(navigationTreeStore.getState(), itemLink.ref.path);

beforeEach(() => {
	resetNavigationTreeStore();
	seedTree([fragments]);
});

describe("the article menu of a catalog with limited actions", () => {
	test("is not offered for a read-only group, which has no actions", () => {
		behave(true);

		expect(hasMenu(fragments)).toBe(false);
	});

	test("is offered for a tool inside a group", () => {
		behave(true);

		expect(hasMenu(article("fragments/a"))).toBe(true);
	});

	test("stays for a read-only group of a catalog without limited actions", () => {
		behave(false);

		expect(hasMenu(fragments)).toBe(true);
	});
});
