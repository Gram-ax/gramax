import type { PageProps } from "@components/Pages/models/Pages";
import type PageDataContext from "@core/Context/PageDataContext";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { ApiUrlCreatorStoreProvider } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { ContentLanguage } from "@ext/localization/core/model/Language";
import t from "@ext/localization/locale/translate";
import type { MaterialUsageEvent, MaterialUsageItem } from "@ext/serach/Searcher";
import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "@ui-kit/Button";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import { useEffect, useRef } from "react";
import { userEvent, within } from "storybook/test";
import FragmentUsages from "./FragmentUsages";

const material = { kind: "fragment" as const, owner: "tools", path: "tools/fragments/intro.md" };
const reference = { kind: "fragment" as const, id: "intro", lookedUpIn: "docs", scope: "workspace" };
const catalog = { name: "docs", title: "Руководство пользователя" };
const item: MaterialUsageItem = {
	catalog,
	article: {
		path: "docs/getting-started.md",
		pathname: "/docs/getting-started",
		title: "Начало работы",
		language: ContentLanguage.ru,
	},
	target: {
		material,
		selectionReference: reference,
		consumer: { catalogName: "docs", articlePath: "docs/getting-started.md", language: ContentLanguage.ru },
		chain: [],
	},
};
const portion: MaterialUsageEvent = { type: "catalog", catalog, items: [item] };
const complete: MaterialUsageEvent = { type: "complete", failedCatalogs: [] };
const pageData = {
	isLogged: true,
	conf: { version: "6.3.1", basePath: "", isReadOnly: false },
	workspace: { current: "/workspace", workspaces: [{ path: "/workspace", name: "Документация" }] },
} as PageDataContext;
const pageProps = { context: pageData } as PageProps;
const apiUrlCreator = new ApiUrlCreator("", "docs");

const withEvents =
	(events: MaterialUsageEvent[] | "loading"): Decorator =>
	(Story) => {
		const original = useRef(window.fetch).current;
		window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
			const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
			if (!url.includes("/api/elements/fragment/getMaterialUsages")) return original(input, init);
			const body = new ReadableStream<Uint8Array>({
				start(controller) {
					if (events === "loading") return;
					controller.enqueue(
						new TextEncoder().encode(events.map((event) => JSON.stringify(event)).join("\n")),
					);
					controller.close();
				},
			});
			return Promise.resolve(new Response(body, { headers: { "content-type": "application/x-ndjson" } }));
		}) as typeof window.fetch;
		useEffect(
			() => () => {
				window.fetch = original;
			},
			[original],
		);
		return (
			<PageDataContextService.Provider value={pageData}>
				<WorkspaceService.Init pageProps={pageProps}>
					<ApiUrlCreatorStoreProvider value={apiUrlCreator}>
						<ComponentVariantProvider variant="glass">
							<div className="min-h-80 p-4">
								<Story />
							</div>
						</ComponentVariantProvider>
					</ApiUrlCreatorStoreProvider>
				</WorkspaceService.Init>
			</PageDataContextService.Provider>
		);
	};

const meta = {
	title: "core/extensions/markdown/elements/fragment/Tab/FragmentUsages",
	component: FragmentUsages,
	parameters: { layout: "fullscreen" },
	args: {
		material,
		selectionReference: reference,
		coverage: { type: "workspace" },
		trigger: <Button>Usages</Button>,
	},
	render: (args) => <FragmentUsages {...args} trigger={<Button>{t("view-usage")}</Button>} />,
	play: async ({ canvasElement }) => {
		await userEvent.click(within(canvasElement).getByRole("button"));
		await within(canvasElement.ownerDocument.body).findByRole("status");
	},
} satisfies Meta<typeof FragmentUsages>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Loading: Story = { args: meta.args, decorators: [withEvents("loading")] };
export const Complete: Story = { args: meta.args, decorators: [withEvents([portion, complete])] };
export const Empty: Story = { decorators: [withEvents([complete])], args: { fragmentId: "intro" } };
export const Partial: Story = {
	args: meta.args,
	decorators: [
		withEvents([
			portion,
			{
				type: "partial",
				failedCatalogs: [
					{
						name: "api-v1",
						title: "Справочник API",
						pathname: "/gitlab.example/team/api-v1/release%2F1/-/",
						diagnostic: {
							reason: "content-unavailable",
							articles: [{ title: "Авторизация", pathname: "/api-v1/auth" }],
						},
					},
					{
						name: "api-v2",
						title: "Справочник API",
						pathname: "/gitlab.example/team/api-v2/next/-/",
						diagnostic: { reason: "catalog-unavailable" },
					},
					{
						name: "architecture",
						title: "Архитектура информационной системы и интеграции корпоративных сервисов",
						pathname: "/architecture",
						diagnostic: { reason: "changed" },
					},
				],
			},
		]),
	],
};
