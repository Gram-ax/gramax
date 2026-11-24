import type { HomePageData, Section } from "@core/SitePresenter/SitePresenter";
import { render, screen } from "@testing-library/react";
import { HomePageCatalogListContent } from "./HomePageCatalogListContent";

jest.mock("@components/HomePage/AvailableCatalogs/useLoadAvailableCatalogs", () => ({
	useLoadAvailableCatalogs: () => false,
}));
jest.mock("@components/HomePage/Groups", () => () => <div>Home layout</div>);
jest.mock("@components/HomePage/NoneGroups", () => () => <div>Empty workspace</div>);
jest.mock("@ext/article/Favorite/components/FavoriteCatalogLinkService", () => ({
	Init: ({ children }: { children: React.ReactNode }) => children,
}));

const section = (overrides: Partial<Section> = {}): Section => ({
	title: "Home",
	href: "/",
	catalogLinks: [],
	...overrides,
});
const data = (global = section(), personal = global): HomePageData => ({
	catalogsLinks: [],
	hasPersonalOverride: false,
	views: {
		global: { section: global, breadcrumb: [] },
		personal: { section: personal, breadcrumb: [] },
	},
});
const widget = { type: "widget", id: "image", widget: "html", w: 2, h: 2, props: { html: "" } } as const;

test.each(["global", "personal"] as const)("shows %s widgets without catalogs", (scope) => {
	const home = data();
	home.views[scope].section = section({ layoutItems: [widget] });
	render(<HomePageCatalogListContent data={home} />);
	expect(screen.queryByText("Home layout")).not.toBeNull();
	expect(screen.queryByText("Empty workspace")).toBeNull();
});

test("shows widgets inside sections without catalogs", () => {
	const home = data(section({ sections: { info: section({ layoutItems: [widget] }) } }));
	render(<HomePageCatalogListContent data={home} />);
	expect(screen.queryByText("Home layout")).not.toBeNull();
});

test("keeps the welcome screen when there are no catalogs or widgets", () => {
	render(<HomePageCatalogListContent data={data()} />);
	expect(screen.queryByText("Empty workspace")).not.toBeNull();
});

test("empty sections do not hide the welcome screen", () => {
	render(<HomePageCatalogListContent data={data(section({ sections: { empty: section() } }))} />);
	expect(screen.queryByText("Empty workspace")).not.toBeNull();
});

test("unknown widget kinds do not hide the welcome screen", () => {
	const unknown = { ...widget, widget: "future-widget" } as unknown as typeof widget;
	render(<HomePageCatalogListContent data={data(section({ layoutItems: [unknown] }))} />);
	expect(screen.queryByText("Empty workspace")).not.toBeNull();
});

test("keeps showing catalogs without widgets", () => {
	const home = data();
	home.catalogsLinks = [{ name: "catalog" }] as HomePageData["catalogsLinks"];
	render(<HomePageCatalogListContent data={home} />);
	expect(screen.queryByText("Home layout")).not.toBeNull();
});
