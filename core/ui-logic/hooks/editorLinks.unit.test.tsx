/** @jest-environment-options {"url":"https://company.example/editor"} */
import { URL as NativeURL } from "node:url";
import type { Environment } from "@app/resolveModule/env";
import type { PageProps } from "@components/Pages/models/Pages";
import type { ClientArticleProps } from "@core/SitePresenter/SitePresenter";
import PlatformService from "@core-ui/ContextServices/PlatformService";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { tryCopyToClipboard } from "@core-ui/utils/clipboard";
import { GeneralPropsSection } from "@ext/item/actions/propsEditor/components/sections/GeneralPropsSection";
import type { PropsEditorFormValues } from "@ext/item/actions/propsEditor/logic/propsEditorFormSchema";
import t from "@ext/localization/locale/translate";
import { ViewLinkMenu } from "@ext/markdown/elements/link/edit/components/LinkMenu/ViewLinkMenu";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import { cachedSettingsStore } from "@ext/settings/logic/cachedSettingsStore";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Form } from "@ui-kit/Form";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { ReactElement } from "react";
import { useForm } from "react-hook-form";

jest.mock("@core-ui/utils/clipboard", () => ({ tryCopyToClipboard: jest.fn(async () => true) }));

const canParse = URL.canParse;
beforeAll(() => {
	URL.canParse = NativeURL.canParse;
});
afterAll(() => {
	URL.canParse = canParse;
});

const Properties = () => {
	const form = useForm<PropsEditorFormValues>({ defaultValues: { title: "Article", fileName: "article" } });
	return (
		<Form {...form}>
			<GeneralPropsSection
				form={form}
				isCategory={false}
				item={{ logicPath: "catalog/article" } as ClientArticleProps}
				itemLink={{ ref: { path: "catalog/article.md" } } as ItemLink}
			/>
		</Form>
	);
};

const renderInEditor = (element: ReactElement, environment: Environment, webEditorUrl?: string) => {
	const pageProps = {
		context: {
			workspace: { current: "workspace", workspaces: [{ path: "workspace", webEditorUrl }] },
		},
	} as PageProps;
	return render(
		<PlatformService.Provider value={environment}>
			<WorkspaceService.Init pageProps={pageProps}>
				<TooltipProvider>{element}</TooltipProvider>
			</WorkspaceService.Init>
		</PlatformService.Provider>,
	);
};

beforeEach(() => {
	jest.clearAllMocks();
	cachedSettingsStore.getState().set("services.web-editor.endpoint", "https://app.gram.ax");
});

test.each([
	["web", undefined, "https://company.example"],
	["web", "https://explicit.example/", "https://explicit.example"],
	["tauri", undefined, "https://app.gram.ax"],
] as const)("article URL prefix in %s with override %s", (environment, webEditorUrl, expected) => {
	renderInEditor(<Properties />, environment, webEditorUrl);
	expect(screen.getByText(`${expected}/catalog`)).toBeTruthy();
});

test.each([
	["web", undefined, "https://company.example/article"],
	["web", "https://explicit.example/", "https://explicit.example/article"],
	["tauri", undefined, "https://app.gram.ax/article"],
] as const)("copying a link in %s with override %s", async (environment, webEditorUrl, expected) => {
	renderInEditor(
		<ViewLinkMenu
			href="/article"
			icon="link"
			isExternalLink={false}
			itemName="Article"
			onDelete={() => {}}
			setMode={() => {}}
		/>,
		environment,
		webEditorUrl,
	);
	await act(async () => fireEvent.click(screen.getByRole("button", { name: t("copy") })));
	expect(tryCopyToClipboard).toHaveBeenCalledWith(expected, { showPopover: false });
});
