import NavigationTabsService from "@components/Layouts/LeftNavigationTabs/NavigationTabsService";
import type { PageProps } from "@components/Pages/models/Pages";
import type { ClientCatalogProps } from "@core/SitePresenter/SitePresenter";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { CatalogStoreProvider } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import AgentSkillService from "@ext/agent/components/skills/AgentSkillService";
import InboxService from "@ext/inbox/components/InboxService";
import FragmentService from "@ext/markdown/elements/fragment/edit/components/Tab/FragmentService";
import PropertyServiceProvider from "@ext/properties/components/PropertyService";
import { PropertyTypes } from "@ext/properties/models";
import SearchQueryService from "@ext/serach/components/SearchQueryContext";
import TemplateService from "@ext/templates/components/TemplateService";
import type { TemplateItemProps } from "@ext/templates/components/TemplatesPanel/types/constants";
import { act, render } from "@testing-library/react";
import { memo, type ReactElement } from "react";

const trackRenders = (useValue: () => unknown) => {
	const renders: unknown[] = [];
	const Probe = memo(() => {
		renders.push(useValue());
		return null;
	});
	return { renders, probe: <Probe /> };
};

const NavigationTabsInit = NavigationTabsService.Init.bind(NavigationTabsService);
const SearchQueryInit = SearchQueryService.Init.bind(SearchQueryService);

describe("a context service, when the tree above it re-renders", () => {
	test.each<[string, (children: ReactElement) => ReactElement, () => unknown]>([
		[
			"NavigationTabsService",
			(c) => <NavigationTabsInit>{c}</NavigationTabsInit>,
			() => NavigationTabsService.value,
		],
		["InboxService", (c) => <InboxService.Provider>{c}</InboxService.Provider>, () => InboxService.value],
		["FragmentService", (c) => <FragmentService.Init>{c}</FragmentService.Init>, () => FragmentService.value],
		["TemplateService", (c) => <TemplateService.Init>{c}</TemplateService.Init>, () => TemplateService.value],
		[
			"AgentSkillService",
			(c) => <AgentSkillService.Init>{c}</AgentSkillService.Init>,
			() => AgentSkillService.value,
		],
		["SearchQueryService", (c) => <SearchQueryInit>{c}</SearchQueryInit>, () => SearchQueryService.value],
	])("%s does not re-render its consumers", (_, wrap, useValue) => {
		const { renders, probe } = trackRenders(useValue);

		const view = render(wrap(probe));
		const settled = renders.length;
		act(() => view.rerender(wrap(probe)));

		expect(renders).toHaveLength(settled);
	});
});

describe("a context service, when an article switch brings equal data", () => {
	const pageProps = (): PageProps =>
		({
			context: {
				workspace: {
					current: "/ws",
					workspaces: [{ path: "/ws", name: "Workspace", groups: { docs: { title: "Docs" } } }],
				},
			},
		}) as unknown as PageProps;

	test("PageDataContextService keeps the context", () => {
		const PageDataInit = PageDataContextService.Init.bind(PageDataContextService);
		const { renders, probe } = trackRenders(() => PageDataContextService.value);

		const view = render(<PageDataInit pageProps={pageProps()}>{probe}</PageDataInit>);
		act(() => view.rerender(<PageDataInit pageProps={pageProps()}>{probe}</PageDataInit>));

		expect(renders).toHaveLength(1);
	});

	test("WorkspaceService keeps the current workspace", () => {
		const WorkspaceInit = WorkspaceService.Init.bind(WorkspaceService);
		const { renders, probe } = trackRenders(() => WorkspaceService.current());

		const view = render(<WorkspaceInit pageProps={pageProps()}>{probe}</WorkspaceInit>);
		act(() => view.rerender(<WorkspaceInit pageProps={pageProps()}>{probe}</WorkspaceInit>));

		expect(renders).toHaveLength(1);
	});

	test("PropertyService keeps the catalog properties", () => {
		const catalog = () =>
			({
				name: "docs",
				properties: [{ id: "status", name: "Status", type: PropertyTypes.enum, values: ["draft", "done"] }],
			}) as unknown as ClientCatalogProps;
		const tree = (probe: ReactElement) => (
			<CatalogStoreProvider data={catalog()}>
				<PropertyServiceProvider.Provider>{probe}</PropertyServiceProvider.Provider>
			</CatalogStoreProvider>
		);
		const { renders, probe } = trackRenders(() => PropertyServiceProvider.value);

		const view = render(tree(probe));
		const settled = renders.length;
		act(() => view.rerender(tree(probe)));

		expect(renders).toHaveLength(settled);
	});

	test("TemplateService ignores a refetched list it already has", () => {
		const templates = (): TemplateItemProps[] =>
			[{ id: "meeting", title: "Meeting notes" }] as unknown as TemplateItemProps[];
		const { renders, probe } = trackRenders(() => TemplateService.value);

		render(<TemplateService.Init>{probe}</TemplateService.Init>);
		act(() => TemplateService.setItems(templates()));
		const settled = renders.length;
		act(() => TemplateService.setItems(templates()));

		expect(renders).toHaveLength(settled);
	});
});
