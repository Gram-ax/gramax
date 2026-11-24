/** @jest-environment-options {"url":"https://company.example/editor"} */
import type { Environment } from "@app/resolveModule/env";
import type { PageProps } from "@components/Pages/models/Pages";
import PlatformService from "@core-ui/ContextServices/PlatformService";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { tryCopyToClipboard } from "@core-ui/utils/clipboard";
import { cachedSettingsStore } from "@ext/settings/logic/cachedSettingsStore";
import { fireEvent, render, screen } from "@testing-library/react";
import ShareAction from "./ShareAction";

jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({ path: "/current-article" }) }));
jest.mock("@core-ui/utils/clipboard", () => ({ tryCopyToClipboard: jest.fn() }));
jest.mock("@core-ui/ContextServices/ModalToOpenService/ModalToOpenService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM interop
	__esModule: true,
	default: { setValue: jest.fn(), resetValue: jest.fn() },
}));

const articlePath = "/git.example/team/docs/master/-/article";

const share = (environment: Environment, webEditorUrl?: string | null) => {
	const pageProps = {
		context: {
			workspace: {
				current: "workspace",
				workspaces: [{ path: "workspace", webEditorUrl }],
			},
		},
	} as PageProps;
	render(
		<PlatformService.Provider value={environment}>
			<WorkspaceService.Init pageProps={pageProps}>
				<ShareAction copyOnly isArticle path={articlePath} variant="Button" />
			</WorkspaceService.Init>
		</PlatformService.Provider>,
	);
	fireEvent.click(screen.getByRole("button"));
};

beforeEach(() => {
	jest.clearAllMocks();
	cachedSettingsStore.getState().set("services.web-editor.endpoint", "https://app.gram.ax");
});

describe("Sharing an article", () => {
	test.each([undefined, null, ""])("uses the browser's domain without WEB_EDITOR_URL (%s)", (webEditorUrl) => {
		share("web", webEditorUrl);
		expect(tryCopyToClipboard).toHaveBeenCalledWith(
			"https://company.example/git.example/team/docs/master/-/article",
		);
	});

	test("ignores a cached desktop endpoint in the browser", () => {
		cachedSettingsStore.getState().set("services.web-editor.endpoint", "https://stale.example");
		share("web");
		expect(tryCopyToClipboard).toHaveBeenCalledWith(
			"https://company.example/git.example/team/docs/master/-/article",
		);
	});

	test("uses the explicitly configured WEB_EDITOR_URL in the browser", () => {
		share("web", "https://editor.example/subpath/");
		expect(tryCopyToClipboard).toHaveBeenCalledWith(
			"https://editor.example/subpath/git.example/team/docs/master/-/article",
		);
	});

	test("accepts app.gram.ax when WEB_EDITOR_URL explicitly contains it", () => {
		share("web", "https://app.gram.ax");
		expect(tryCopyToClipboard).toHaveBeenCalledWith("https://app.gram.ax/git.example/team/docs/master/-/article");
	});

	test("keeps the configured desktop endpoint", () => {
		cachedSettingsStore.getState().set("services.web-editor.endpoint", "https://desktop.example");
		share("tauri");
		expect(tryCopyToClipboard).toHaveBeenCalledWith(
			"https://desktop.example/git.example/team/docs/master/-/article",
		);
	});
});
