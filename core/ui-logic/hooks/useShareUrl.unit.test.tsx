/** @jest-environment-options {"url":"https://company.example/editor"} */
import type { Environment } from "@app/resolveModule/env";
import type { PageProps } from "@components/Pages/models/Pages";
import type PageDataContext from "@core/Context/PageDataContext";
import PlatformService from "@core-ui/ContextServices/PlatformService";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { useShareUrl } from "@core-ui/hooks/useShareUrl";
import { PlatformServiceNew } from "@core-ui/PlatformService";
import { cachedSettingsStore } from "@ext/settings/logic/cachedSettingsStore";
import { useHydrateSettings } from "@ext/settings/logic/hooks";
import { act, renderHook } from "@testing-library/react";
import type { ReactElement } from "react";

const articlePath = "/git.example/team/docs/master/-/article";

const shareUrl = (environment: Environment, webEditorUrl?: string | null) => {
	const pageProps = {
		context: {
			workspace: {
				current: "workspace",
				workspaces: [{ path: "workspace", webEditorUrl }],
			},
		},
	} as PageProps;
	const wrapper = ({ children }: { children: ReactElement }) => (
		<PlatformService.Provider value={environment}>
			<WorkspaceService.Init pageProps={pageProps}>{children}</WorkspaceService.Init>
		</PlatformService.Provider>
	);
	return renderHook(() => useShareUrl(articlePath), { wrapper }).result.current;
};

beforeEach(() => {
	cachedSettingsStore.getState().set("services.web-editor.endpoint", "https://app.gram.ax");
});

describe("Sharing an article", () => {
	test.each([undefined, null, ""])("uses the browser's domain without WEB_EDITOR_URL (%s)", (webEditorUrl) => {
		expect(shareUrl("web", webEditorUrl)).toBe("https://company.example/git.example/team/docs/master/-/article");
	});

	test("ignores a cached desktop endpoint in the browser", () => {
		cachedSettingsStore.getState().set("services.web-editor.endpoint", "https://stale.example");
		expect(shareUrl("web")).toBe("https://company.example/git.example/team/docs/master/-/article");
	});

	test("uses the explicitly configured WEB_EDITOR_URL in the browser", () => {
		expect(shareUrl("web", "https://editor.example/subpath/")).toBe(
			"https://editor.example/subpath/git.example/team/docs/master/-/article",
		);
	});

	test("accepts app.gram.ax when WEB_EDITOR_URL explicitly contains it", () => {
		expect(shareUrl("web", "https://app.gram.ax")).toBe(
			"https://app.gram.ax/git.example/team/docs/master/-/article",
		);
	});

	test("keeps the configured desktop endpoint", () => {
		cachedSettingsStore.getState().set("services.web-editor.endpoint", "https://desktop.example");
		expect(shareUrl("tauri")).toBe("https://desktop.example/git.example/team/docs/master/-/article");
	});

	test.each(["static", "docportal"] as const)(
		"uses the browser's domain on %s regardless of default endpoint or WEB_EDITOR_URL",
		(environment) => {
			expect(shareUrl(environment)).toBe("https://company.example/git.example/team/docs/master/-/article");
			expect(shareUrl(environment, "https://editor.example")).toBe(
				"https://company.example/git.example/team/docs/master/-/article",
			);
		},
	);
});

describe("Sharing after a desktop workspace change", () => {
	const catalogPath = "/git.example/team/docs/master/-";
	const page = (current: string, endpoint?: string, appEndpoint?: string) =>
		({
			context: {
				workspace: { current, defaultPath: "open-source", workspaces: [] },
				settings: endpoint ? { services: { "web-editor": { endpoint } } } : {},
				appSettings: appEndpoint ? { services: { "web-editor": { endpoint: appEndpoint } } } : {},
			} satisfies Partial<PageDataContext>,
		}) as PageProps;

	const renderShareLinks = (initialProps: PageProps) =>
		renderHook(
			(pageProps) => {
				useHydrateSettings(pageProps);
				return { article: useShareUrl(articlePath), catalog: useShareUrl(catalogPath) };
			},
			{
				initialProps,
				wrapper: ({ children }: { children: ReactElement }) => (
					<PlatformService.Provider value="tauri">{children}</PlatformService.Provider>
				),
			},
		);

	beforeEach(() => {
		jest.spyOn(PlatformServiceNew, "isDesktop", "get").mockReturnValue(true);
		jest.spyOn(PlatformServiceNew, "isHostedSsr", "get").mockReturnValue(false);
	});
	afterEach(() => jest.restoreAllMocks());

	test.each([
		["GES", "https://ges.example"],
		["GES Cloud", "https://organization.gram.ax"],
	])("uses the public editor after leaving %s", (workspace, endpoint) => {
		const { result, rerender } = renderShareLinks(page(workspace, endpoint));
		expect(result.current).toEqual({ article: endpoint + articlePath, catalog: endpoint + catalogPath });

		rerender(page("open-source"));
		expect(result.current).toEqual({
			article: `https://app.gram.ax${articlePath}`,
			catalog: `https://app.gram.ax${catalogPath}`,
		});
	});

	test("falls back to the configured app endpoint when the next workspace has no override", () => {
		const appEndpoint = "https://desktop.example";
		const workspaceEndpoint = "https://ges.example";
		const { result, rerender } = renderShareLinks(page("ges", workspaceEndpoint, appEndpoint));
		expect(result.current.article).toBe(workspaceEndpoint + articlePath);

		rerender(page("open-source", undefined, appEndpoint));
		expect(result.current.article).toBe(appEndpoint + articlePath);
	});

	test("keeps a local edit across article navigation and discards it on workspace switch", () => {
		const { result, rerender } = renderShareLinks(page("workspace"));
		const editedEndpoint = "https://edited.example";
		act(() => cachedSettingsStore.getState().set("services.web-editor.endpoint", editedEndpoint));

		rerender(page("workspace"));
		expect(result.current.article).toBe(editedEndpoint + articlePath);

		rerender(page("open-source"));
		expect(result.current.article).toBe(`https://app.gram.ax${articlePath}`);
	});

	test("skips cache updates when navigating or switching to a workspace with the same endpoint", () => {
		const { rerender } = renderShareLinks(page("workspace"));
		const onSettingsChange = jest.fn();
		const unsubscribe = cachedSettingsStore.subscribe(onSettingsChange);

		try {
			rerender(page("workspace"));
			rerender(page("open-source"));
			expect(onSettingsChange).not.toHaveBeenCalled();
		} finally {
			unsubscribe();
		}
	});

	test("replaces a stale cached endpoint on the initial Open Source page", () => {
		cachedSettingsStore.getState().set("services.web-editor.endpoint", "https://stale.example");

		const { result } = renderShareLinks(page("open-source"));
		expect(result.current.article).toBe(`https://app.gram.ax${articlePath}`);
	});
});
