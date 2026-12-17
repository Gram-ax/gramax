import type { HomePageProps } from "@components/Pages/models/Pages";
import type { Section } from "@core/SitePresenter/SitePresenter";
import { WorkspaceView } from "@ext/workspace/WorkspaceConfig";
import { renderHook } from "@testing-library/react";
import { useHomepageLayoutStore } from "../store/homepageLayoutStore";
import { catalogItem } from "../utils/homeLayoutBuilders";
import type { HomeSections } from "../utils/homeLayoutTypes";
import useCloneLanding from "./useCloneLanding";

const mockPushPath = jest.fn().mockResolvedValue(undefined);
const mockRequestReveal = jest.fn();
const mockLoadHomePage = jest.fn();

jest.mock("@core-ui/hooks/useApi", () => ({
	useApi: () => ({ call: mockLoadHomePage }),
}));
jest.mock("@ext/article/Favorite/components/FavoriteService", () => ({
	value: { catalogs: [] },
}));

jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({ pushPath: mockPushPath }) }));
jest.mock("../scroll/homeScrollMemory", () => ({
	requestHomeReveal: (...args: unknown[]) => mockRequestReveal(...args),
}));
jest.mock("@ext/localization/locale/translate", () => (key: string) => key);

const layout = (): HomeSections => [
	{
		id: "docs",
		items: [
			catalogItem("a"),
			{ type: "folder", id: "guides", title: "Guides", items: ["g"], href: "/home/docs/guides" },
		],
	},
];

const setLayout = (sections: HomeSections) =>
	useHomepageLayoutStore.setState((state) => ({
		views: { ...state.views, [state.activeView]: { sections } },
	}));

const land = async (name: string) => {
	const goHome = jest.fn();
	const { result } = renderHook(() => useCloneLanding());
	await result.current(name, goHome);
	return goHome;
};

describe("useCloneLanding", () => {
	afterEach(() => {
		setLayout([]);
		useHomepageLayoutStore.setState({ activeView: "global" });
		jest.clearAllMocks();
	});

	test("a catalog that lives only in a folder opens the folder and asks it to reveal the card", async () => {
		setLayout(layout());

		const goHome = await land("g");

		expect(mockPushPath).toHaveBeenCalledWith("/home/docs/guides");
		expect(goHome).not.toHaveBeenCalled();
		expect(mockRequestReveal).toHaveBeenCalledWith("/home/docs/guides", '[data-catalog-card="g"]', {
			overSaved: true,
		});
	});

	test("a catalog shown right in a section goes home and asks the home page to reveal its card", async () => {
		setLayout(layout());

		const goHome = await land("a");

		expect(goHome).toHaveBeenCalledTimes(1);
		expect(mockPushPath).not.toHaveBeenCalled();
		expect(mockRequestReveal).toHaveBeenCalledWith("/", '[data-catalog-card="a"]', { overSaved: true });
		expect(mockLoadHomePage).not.toHaveBeenCalled();
	});

	test("the reveal is requested before the navigation, so the screen it leads to finds it", async () => {
		setLayout(layout());
		mockPushPath.mockImplementationOnce(() => {
			expect(mockRequestReveal).toHaveBeenCalledTimes(1);
			return Promise.resolve();
		});

		await land("g");

		expect(mockPushPath).toHaveBeenCalledTimes(1);
	});

	test.each(["global", "personal"] as const)(
		"cold entry loads the %s root layout before navigating, without Groups mounting",
		async (activeView) => {
			useHomepageLayoutStore.setState({ activeView });
			const folder: Section = {
				title: "Guides",
				href: `/home/${activeView}/guides`,
				catalogLinks: [{ name: "g" } as Section["catalogLinks"][number]],
			};
			const root: Section = {
				title: "",
				href: "/",
				catalogLinks: [],
				sections: {
					docs: {
						title: "Docs",
						href: "/home/docs",
						view: WorkspaceView.section,
						catalogLinks: [],
						sections: { guides: folder },
					},
				},
			};
			let resolvePage: (page: Partial<HomePageProps>) => void;
			mockLoadHomePage.mockReturnValueOnce(
				new Promise((resolve) => {
					resolvePage = resolve;
				}),
			);
			const landing = land("g");

			expect(mockLoadHomePage).toHaveBeenCalledTimes(1);
			expect(mockPushPath).not.toHaveBeenCalled();
			expect(mockRequestReveal).not.toHaveBeenCalled();
			resolvePage({
				page: "home",
				data: {
					catalogsLinks: [],
					hasPersonalOverride: true,
					// The current page may be a folder; landing must use the root layout.
					views: {
						global: { section: folder, breadcrumb: [] },
						personal: { section: folder, breadcrumb: [] },
					},
					rootSections: {
						global: activeView === "global" ? root : folder,
						personal: activeView === "personal" ? root : folder,
					},
				},
			});
			const goHome = await landing;

			expect(goHome).not.toHaveBeenCalled();
			expect(mockPushPath).toHaveBeenCalledWith(folder.href);
			expect(mockRequestReveal).toHaveBeenCalledWith(folder.href, '[data-catalog-card="g"]', { overSaved: true });
		},
	);

	test("a failed layout request still leads to the home page", async () => {
		mockLoadHomePage.mockResolvedValueOnce(undefined);

		const goHome = await land("g");

		expect(goHome).toHaveBeenCalledTimes(1);
		expect(mockPushPath).not.toHaveBeenCalled();
	});

	test("forwards replace option when navigating to a folder", async () => {
		setLayout(layout());
		const goHome = jest.fn();
		const { result } = renderHook(() => useCloneLanding());

		await result.current("g", goHome, { replace: true });

		expect(mockPushPath).toHaveBeenCalledWith("/home/docs/guides", undefined, { replace: true });
	});
});
