import type { Environment } from "@app/resolveModule/env";
import Anchor from "@components/controls/Anchor";
import type { ClientArticleProps } from "@core/SitePresenter/SitePresenter";
import PlatformService from "@core-ui/ContextServices/PlatformService";
import { ArticlePropsStoreProvider } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import { render, screen } from "@testing-library/react";

jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({ basePath: "" }) }));

const renderHashLink = (environment: Environment) => {
	render(
		<PlatformService.Provider value={environment}>
			<ArticlePropsStoreProvider data={{ logicPath: "docs-gramax/page" } as ClientArticleProps}>
				<Anchor hash="" href="#command">
					commands
				</Anchor>
			</ArticlePropsStoreProvider>
		</PlatformService.Provider>,
	);
	return screen.getByText("commands").closest("a").getAttribute("href");
};

describe("A link to a heading of the same article", () => {
	test.each<Environment>(["cli", "static"])(
		"on a %s site, leads to the article itself, not to the site root",
		(env) => {
			expect(renderHashLink(env)).toBe("docs-gramax/page#command");
		},
	);

	test.each<Environment>(["web", "tauri", "docportal"])("in %s, stays a bare hash", (env) => {
		expect(renderHashLink(env)).toBe("#command");
	});
});
