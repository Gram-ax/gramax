import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import type { CatalogError, CatalogErrors } from "@ext/healthcheck/logic/Healthcheck";
import { render } from "@testing-library/react";
import { createElement, type ReactNode } from "react";

jest.mock("@ext/localization/locale/translate", () => {
	const en = require("@ext/localization/locale/locale.en").default;
	return {
		// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
		__esModule: true,
		default: (key: string) => en[key] ?? key,
	};
});

jest.mock("@components/Atoms/Link", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: ({ children }: { children: ReactNode }) => require("react").createElement("a", null, children),
}));

jest.mock("@ui-kit/Tooltip", () => {
	const passThrough = ({ children }: { children: ReactNode }) =>
		require("react").createElement("span", null, children);
	return {
		TextOverflowTooltip: passThrough,
		Tooltip: passThrough,
		TooltipTrigger: passThrough,
		TooltipContent: () => null,
	};
});

jest.mock("@ui-kit/Icon", () => ({ Icon: () => null }));

jest.mock("@core-ui/HigherOrderComponent/IsReadOnlyHOC", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => null,
}));

jest.mock("@core-ui/hooks/usePlatform", () => ({
	usePlatform: () => ({ isTauri: false }),
}));

const brokenLinkItem = {
	props: {},
	logicPath: "cat/guide",
	getTitle: () => "Guide",
	ref: { path: { value: "guide.md" } },
	parsedContent: {
		read: async (fn: (content: unknown) => unknown) =>
			fn({
				parsedContext: {
					getLinkManager: () => ({ linkResources: [], resources: [new Path("missing.md")] }),
					getResourceManager: () => ({
						resources: [],
						exists: () => false,
						getAbsolutePath: (path: Path) => path,
					}),
					icons: [],
				},
				renderTree: null,
			}),
	},
} as unknown as Article;

// The real checker is the producer of both groups' rows — the point of the test is
// that the aliases group ends up structurally identical to a sibling group.
const runHealthcheck = async (): Promise<CatalogErrors> => {
	const Healthcheck = require("@ext/healthcheck/logic/Healthcheck").default;
	const healthcheck = new Healthcheck(
		{} as FileProvider,
		{
			props: {},
			ctx: { contentLanguage: "en", user: { type: "base" } },
			getContentItems: () => [brokenLinkItem],
			getCategories: () => [],
			getRootCategory: () => null,
			findArticle: () => undefined,
			customProviders: {
				iconProvider: { getIconByCode: async () => null },
				commentProvider: { getComments: async () => null, isAssigned: () => true },
			},
			getPathnameData: (item: Article) => ({ catalogName: "cat", itemLogicPath: item.logicPath }),
			deref: {
				aliases: {
					diagnostics: () => [{ kind: "duplicate", path: "cat/legacy", winner: "cat/new", loser: "cat/old" }],
				},
				relativeLogicPath: (logicPath: string) => logicPath.replace(/^cat\//, ""),
			},
		} as unknown as ContextualCatalog,
		"https://app.gram.ax",
	);

	return healthcheck.checkCatalog();
};

const renderFinding = (error: CatalogError) => {
	const HealthcheckFinding = require("../HealthcheckFinding").default;
	const { groupFindingsByArticle } = require("@ext/healthcheck/logic/groupFindingsByArticle");
	const [article] = groupFindingsByArticle([error]);
	return render(createElement(HealthcheckFinding, { article, breadcrumb: [], onGoToArticle: () => {} }));
};

const rowShape = (container: HTMLElement) =>
	Array.from(container.querySelector("li")?.children ?? []).map((cell) => cell.tagName);

describe("aliases finding is structurally consistent with sibling findings (#915)", () => {
	test("both findings put their value in the shared code chip", async () => {
		const errors = await runHealthcheck();

		expect(renderFinding(errors.links[0]).container.querySelectorAll("code")).toHaveLength(1);
		expect(
			Array.from(renderFinding(errors.aliases[0]).container.querySelectorAll("code")).map((c) => c.textContent),
		).toEqual(["legacy"]);
	});

	test("both findings build the same row", async () => {
		const errors = await runHealthcheck();

		expect(rowShape(renderFinding(errors.aliases[0]).container)).toEqual(
			rowShape(renderFinding(errors.links[0]).container),
		);
	});

	test("the alias reason is a hint next to the value, naming the article that wins the alias", async () => {
		const errors = await runHealthcheck();

		const { container } = renderFinding(errors.aliases[0]);

		expect(container.querySelector("code")?.nextElementSibling?.textContent).toBe(
			"Taken by new — the path will not work here",
		);
	});
});
