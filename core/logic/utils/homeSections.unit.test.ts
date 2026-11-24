import { buildState } from "@components/HomePage/utils/homeLayoutBuilders";
import type { HomePageBreadcrumb, Section } from "@core/SitePresenter/SitePresenter";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import { type WorkspaceLayoutItem, WorkspaceView } from "@ext/workspace/WorkspaceConfig";
import homeSections from "./homeSections";

// Мокаем функцию перевода
jest.mock("@ext/localization/locale/translate", () => {
	return jest.fn((key: string) => (key === "home" ? "Главная" : key));
});

describe("homeSections", () => {
	describe("isHomeSectionPath", () => {
		test("is true for /home and the paths under it", () => {
			expect(homeSections.isHomeSectionPath("/home")).toBe(true);
			expect(homeSections.isHomeSectionPath("/home/section1")).toBe(true);
			expect(homeSections.isHomeSectionPath("/home/section1/section2")).toBe(true);
		});

		test("should return false for paths not starting with /home", () => {
			expect(homeSections.isHomeSectionPath("/")).toBe(false);
			expect(homeSections.isHomeSectionPath("/section1")).toBe(false);
			expect(homeSections.isHomeSectionPath("/dashboard")).toBe(false);
			expect(homeSections.isHomeSectionPath("")).toBe(false);
		});

		test("is false for a catalog whose name only begins with home", () => {
			expect(homeSections.isHomeSectionPath("/homelab/intro")).toBe(false);
			expect(homeSections.isHomeSectionPath("/home-rename/start")).toBe(false);
			expect(homeSections.isHomeSectionPath("/homework")).toBe(false);
		});
	});

	describe("getHomePathSections", () => {
		test("should return sections for valid /home path", () => {
			expect(homeSections.getHomePathSections("/home")).toEqual([]);
		});

		test("should return sections for path with single section", () => {
			expect(homeSections.getHomePathSections("/home/section1")).toEqual(["section1"]);
		});

		test("should return sections for path with multiple sections", () => {
			expect(homeSections.getHomePathSections("/home/section1/section2")).toEqual(["section1", "section2"]);
		});

		test("should return empty array for paths not starting with /home", () => {
			expect(homeSections.getHomePathSections("/")).toEqual([]);
			expect(homeSections.getHomePathSections("/section1")).toEqual([]);
			expect(homeSections.getHomePathSections("")).toEqual([]);
		});
	});

	describe("getSectionHref", () => {
		test("should create href for empty sections array", () => {
			expect(homeSections.getSectionHref([])).toBe("/home/");
		});

		test("should create href for single section", () => {
			expect(homeSections.getSectionHref(["section1"])).toBe("/home/section1");
		});

		test("should create href for multiple sections", () => {
			expect(homeSections.getSectionHref(["section1", "section2", "section3"])).toBe(
				"/home/section1/section2/section3",
			);
		});
	});

	describe("findSection", () => {
		const mockSection: Section = {
			title: "Главная",
			href: "/",
			catalogLinks: [],
			sections: {
				section1: {
					title: "Секция 1",
					href: "/home/section1",
					catalogLinks: [],
					sections: {
						subsection1: {
							title: "Подсекция 1",
							href: "/home/section1/subsection1",
							catalogLinks: [],
							sections: {},
						},
					},
				},
				section2: {
					title: "Секция 2",
					href: "/home/section2",
					catalogLinks: [],
					sections: {},
				},
			},
		};

		test("should return original section and breadcrumb for empty path", () => {
			const result = homeSections.findSection([], mockSection);

			expect(result.section).toBe(mockSection);
			expect(result.breadcrumb).toEqual([]);
		});

		test("should find first level section", () => {
			const result = homeSections.findSection(["section1"], mockSection);

			expect(result.section).toBe(mockSection.sections!.section1);
			expect(result.breadcrumb).toEqual([
				{ title: "Главная", href: "/" },
				{ title: "Секция 1", href: "/home/section1" },
			]);
		});

		test("should find nested section", () => {
			const result = homeSections.findSection(["section1", "subsection1"], mockSection);

			expect(result.section).toBe(mockSection.sections!.section1.sections!.subsection1);
			expect(result.breadcrumb).toEqual([
				{ title: "Главная", href: "/" },
				{ title: "Секция 1", href: "/home/section1" },
				{ title: "Подсекция 1", href: "/home/section1/subsection1" },
			]);
		});

		test("should return original section if section not found", () => {
			const result = homeSections.findSection(["nonexistent"], mockSection);

			expect(result.section).toBe(mockSection);
			expect(result.breadcrumb).toEqual([]);
		});

		test("should return original section if path partially not found", () => {
			const result = homeSections.findSection(["section1", "nonexistent"], mockSection);

			expect(result.section).toBe(mockSection.sections!.section1);
			expect(result.breadcrumb).toEqual([
				{ title: "Главная", href: "/" },
				{ title: "Секция 1", href: "/home/section1" },
			]);
		});

		test("should use provided breadcrumb", () => {
			const existingBreadcrumb: HomePageBreadcrumb[] = [{ title: "Предыдущая", href: "/previous" }];

			const result = homeSections.findSection(["section1"], mockSection, existingBreadcrumb);

			expect(result.section).toBe(mockSection.sections!.section1);
			expect(result.breadcrumb).toEqual([
				{ title: "Предыдущая", href: "/previous" },
				{ title: "Секция 1", href: "/home/section1" },
			]);
		});

		test("should work with section without nested sections", () => {
			const simpleSection: Section = {
				title: "Простая секция",
				href: "/simple",
				catalogLinks: [],
				sections: {},
			};

			const result = homeSections.findSection(["any"], simpleSection);

			expect(result.section).toBe(simpleSection);
			expect(result.breadcrumb).toEqual([]);
		});
	});

	describe("buildHomeLayout", () => {
		const link = (name: string, group = ""): CatalogLink => ({ name, group, title: name }) as CatalogLink;
		const catalog = (name: string): WorkspaceLayoutItem => ({ type: "catalog", name });
		const section = (id: string, items: WorkspaceLayoutItem[] = [], view?: WorkspaceView): WorkspaceLayoutItem => ({
			type: "section",
			id,
			title: id,
			items,
			...(view ? { view } : {}),
		});
		const names = (target?: Section) => (target?.catalogLinks ?? []).map((catalogLink) => catalogLink.name);
		const placements = (root: Section) =>
			buildState(root).sections.flatMap((homeSection) =>
				homeSection.items.flatMap((item) =>
					item.type === "catalog" ? [item.name] : item.type === "folder" ? item.items : [],
				),
			);

		test("puts a catalog the layout does not mention into the section named by its doc-root group", () => {
			const root = homeSections.buildHomeLayout(
				[link("guide", "a")],
				[section("a", [catalog("other")], WorkspaceView.section)],
			);

			expect(names(root.sections.a)).toEqual(["guide"]);
			expect(names(root)).toEqual([]);
		});

		test("keeps a catalog only in the layout section when its doc-root group names another section", () => {
			const root = homeSections.buildHomeLayout(
				[link("guide", "a"), link("other")],
				[
					section("a", [catalog("other")], WorkspaceView.section),
					section("b", [catalog("guide")], WorkspaceView.section),
				],
			);

			expect(names(root.sections.a)).toEqual(["other"]);
			expect(names(root.sections.b)).toEqual(["guide"]);
		});

		test("ignores the doc-root group when the section placing the catalog comes before the group section", () => {
			const root = homeSections.buildHomeLayout(
				[link("guide", "a"), link("other")],
				[
					section("b", [catalog("guide")], WorkspaceView.section),
					section("a", [catalog("other")], WorkspaceView.section),
				],
			);

			expect(names(root.sections.a)).toEqual(["other"]);
			expect(names(root.sections.b)).toEqual(["guide"]);
		});

		test("keeps a catalog at the top level of the layout out of its doc-root group section", () => {
			const root = homeSections.buildHomeLayout(
				[link("guide", "a"), link("other")],
				[section("a", [catalog("other")], WorkspaceView.section), catalog("guide")],
			);

			expect(names(root.sections.a)).toEqual(["other"]);
			expect(names(root)).toEqual(["guide"]);
		});

		test("keeps a catalog in a nested folder out of the parent section named by its doc-root group", () => {
			const root = homeSections.buildHomeLayout(
				[link("guide", "a")],
				[section("a", [section("folder", [catalog("guide")])], WorkspaceView.section)],
			);

			expect(names(root.sections.a)).toEqual([]);
			expect(names(root.sections.a.sections.folder)).toEqual(["guide"]);
		});

		test("places a catalog once when the layout and its doc-root group name the same section", () => {
			const root = homeSections.buildHomeLayout(
				[link("guide", "a")],
				[section("a", [catalog("guide")], WorkspaceView.section)],
			);

			expect(names(root.sections.a)).toEqual(["guide"]);
		});

		test.each<[string, WorkspaceLayoutItem[]]>([
			[
				"another section",
				[
					section("a", [catalog("other")], WorkspaceView.section),
					section("b", [catalog("guide")], WorkspaceView.section),
				],
			],
			["the top level", [section("a", [catalog("other")], WorkspaceView.section), catalog("guide")]],
			["a top-level folder", [section("a", [catalog("other")]), catalog("guide")]],
			["a nested folder", [section("a", [section("folder", [catalog("guide")])], WorkspaceView.section)]],
		])(
			"shows a catalog on the homepage once when the layout puts it in %s and its doc-root group differs",
			(_, items) => {
				const root = homeSections.buildHomeLayout([link("guide", "a"), link("other")], items);

				expect(placements(root).filter((name) => name === "guide")).toEqual(["guide"]);
			},
		);
	});
});
