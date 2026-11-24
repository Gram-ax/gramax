import type { Environment } from "@app/resolveModule/env";
import Anchor from "@components/controls/Anchor";
import type { ClientArticleProps } from "@core/SitePresenter/SitePresenter";
import PlatformService from "@core-ui/ContextServices/PlatformService";
import { ArticlePropsStoreProvider } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import { render, screen } from "@testing-library/react";

const article = { logicPath: "docs-gramax/page" } as ClientArticleProps;

/** A markdown link `[text](#section)` as the article renderer hands it to `Anchor`. */
const renderHashLink = (platform: Environment) => {
	render(
		<PlatformService.Provider value={platform}>
			<ArticlePropsStoreProvider data={article}>
				<Anchor hash="" href="#section">
					text
				</Anchor>
			</ArticlePropsStoreProvider>
		</PlatformService.Provider>,
	);
	return screen.getByText("text").closest("a");
};

describe("A link to a heading of the same article", () => {
	test.each<Environment>(["cli", "static"])(
		"in a static site (%s) points at the current page, not at the <base href> root",
		(platform) => {
			expect(renderHashLink(platform).getAttribute("href")).toBe("docs-gramax/page#section");
		},
	);

	test.each<Environment>(["web", "tauri", "docportal"])("in the app (%s) stays a bare fragment", (platform) => {
		expect(renderHashLink(platform).getAttribute("href")).toBe("#section");
	});
});
