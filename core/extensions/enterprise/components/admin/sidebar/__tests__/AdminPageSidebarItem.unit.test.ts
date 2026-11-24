/** biome-ignore-all lint/style/useNamingConvention: __esModule is jest's ESM interop flag */
import type { AdminSinglePageDescriptor } from "@ext/enterprise/model/AdminPageModel";
import { Page } from "@ext/enterprise/types/Page";
import { getAdminPageTitle } from "@ext/enterprise/utils/getAdminPageTitle";
import { render, screen } from "@testing-library/react";
import { SidebarProvider } from "@ui-kit/Sidebar";
import { createElement } from "react";
import { AdminPageSidebarItem } from "../AdminPageSidebarItem";

// AdminPageModel имеет реальный импорт всех страниц админки (за ним тянется весь редактор статьи) — не грузим его.
jest.mock("@ext/enterprise/model/AdminPageModel", () => ({
	getGroupTargetPage: jest.fn(),
}));

jest.mock("@ext/localization/locale/translate", () => {
	const actual = jest.requireActual("@ext/localization/locale/translate");
	const { default: UiLanguage } = jest.requireActual("@ext/localization/core/model/Language");
	return { __esModule: true, ...actual, default: (key: string) => actual.default(key, UiLanguage.ru) };
});

const model: AdminSinglePageDescriptor = {
	type: "single",
	page: Page.RESOURCES,
	icon: "git-branch",
	component: () => null,
	loader: async () => {},
};

test("Каталоги, а не Репозитории", () => {
	render(
		createElement(
			SidebarProvider,
			null,
			createElement(AdminPageSidebarItem, { activePage: Page.RESOURCES, model, tryNavigate: jest.fn() }),
		),
	);

	expect(getAdminPageTitle(Page.RESOURCES)).toBe("Каталоги");
	expect(screen.getByText("Каталоги")).toBeTruthy();
	expect(screen.queryByText("Репозитории")).toBeNull();
});
