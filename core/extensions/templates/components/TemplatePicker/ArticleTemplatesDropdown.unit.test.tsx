import type { ClientArticleProps } from "@core/SitePresenter/SitePresenter";
import { ArticlePropsStoreProvider } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import { render, screen } from "@testing-library/react";
import { ArticleTemplatesDropdown } from "./ArticleTemplatesDropdown";

const mockTemplates = [{ id: "local", title: "Local template" }];

jest.mock("./useTemplatePicker", () => ({
	useTemplatePicker: () => ({ templates: mockTemplates, isReady: true, fetchTemplates: jest.fn() }),
}));
jest.mock("./TemplatePickerItems", () => ({ TemplatePickerItems: () => null }));
jest.mock("@ext/workspaceTools/components/tree/useToolsView", () => ({
	useToolsView: () => ({
		kind: "tree",
		nodes: [
			{
				id: "group",
				title: "Group",
				selectable: false,
				children: [
					{ id: "shared", title: "Shared template", selectable: true, children: [] },
					{ id: "unnamed", title: "", selectable: true, children: [] },
					{ id: "empty", title: "Empty template", selectable: false, children: [] },
				],
			},
		],
	}),
}));
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

const show = (template: string) =>
	render(
		<ArticlePropsStoreProvider data={{ template } as ClientArticleProps}>
			<ArticleTemplatesDropdown itemRefPath="article.md" />
		</ArticlePropsStoreProvider>,
	);

it("names a selected workspace template from its nested tools tree", () => {
	show("shared");
	expect(screen.getByTestId("article-templates").textContent).toContain("Shared template");
});

it("prefers the catalog template matching the id", () => {
	show("local");
	expect(screen.getByTestId("article-templates").textContent).toContain("Local template");
});

it("distinguishes an unnamed workspace template from no selected template", () => {
	show("unnamed");
	expect(screen.getByTestId("article-templates").textContent).toContain("article.no-name");
});

it("keeps the selected template title after its content becomes empty", () => {
	show("empty");
	expect(screen.getByTestId("article-templates").textContent).toContain("Empty template");
});
