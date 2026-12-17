import type { PageProps } from "@components/Pages/models/Pages";
import type { ClientCatalogProps } from "@core/SitePresenter/SitePresenter";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import Workspace from "@core-ui/ContextServices/Workspace";
import { ApiUrlCreatorStoreProvider } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { CatalogStoreProvider } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { ArticleFeedback } from "@ext/enterprise/feedback/components/ArticleFeedback";
import type { ArticleRatingState } from "@ext/enterprise/feedback/types";
import { CATALOG_NAME, withApi } from "@sb/harness";
import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";

const WORKSPACE_PATH = "/workspaces/docs";

const pageProps = (modules: { feedback: boolean }) =>
	({
		context: {
			workspace: {
				current: WORKSPACE_PATH,
				workspaces: [
					{ path: WORKSPACE_PATH, name: "Docs", enterprise: { gesUrl: "https://ges.example", modules } },
				],
			},
		},
	}) as PageProps;

const apiUrlCreator = new ApiUrlCreator("", CATALOG_NAME, "deposits/income.md");

const withPortalContext =
	(catalog: Partial<ClientCatalogProps> = {}, modules = { feedback: true }): Decorator =>
	(Story) => {
		const data = { name: CATALOG_NAME, ...catalog } as ClientCatalogProps;
		return (
			<Workspace.Init pageProps={pageProps(modules)}>
				<ApiUrlCreatorStoreProvider value={apiUrlCreator}>
					<CatalogStoreProvider data={data}>
						<div className="w-[46rem] border border-dashed border-primary-border p-6">
							<Story />
						</div>
					</CatalogStoreProvider>
				</ApiUrlCreatorStoreProvider>
			</Workspace.Init>
		);
	};

const ratingRoutes = (state: ArticleRatingState) => ({
	"enterprise/feedback/ratings/get": () => state,
	"enterprise/feedback/ratings/set": () => ({ success: true }),
});

const SCALE = { kind: "scale", explainUpTo: 2 } as const;

const meta = {
	title: "core/extensions/enterprise/feedback/ArticleFeedback",
	component: ArticleFeedback,
	parameters: { layout: "centered" },
} satisfies Meta<typeof ArticleFeedback>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A signed-in reader who has not rated the article yet. */
export const NotRated: Story = {
	decorators: [withApi(ratingRoutes({ kind: "ready", rating: SCALE, mine: null })), withPortalContext()],
};

/** The mark a reader gave on an earlier visit. */
export const Rated: Story = {
	decorators: [withApi(ratingRoutes({ kind: "ready", rating: SCALE, mine: 4 })), withPortalContext()],
};

/** Pressing a mark: it is chosen and the reader is thanked. */
export const MarkPressed: Story = {
	decorators: [withApi(ratingRoutes({ kind: "ready", rating: SCALE, mine: null })), withPortalContext()],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const stars = (await canvas.findByRole("slider")).querySelectorAll("button");
		await userEvent.click(stars[3]);
		await expect(await canvas.findByText("Спасибо за оценку")).toBeTruthy();
	},
};

/** A low mark: the reader is asked what is wrong with the article. */
export const LowMarkAsksWhy: Story = {
	decorators: [withApi(ratingRoutes({ kind: "ready", rating: SCALE, mine: null })), withPortalContext()],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const stars = (await canvas.findByRole("slider")).querySelectorAll("button");
		await userEvent.click(stars[1]);
		await expect(await canvas.findByPlaceholderText("Что не так со статьей?")).toBeTruthy();
	},
};

/** A workspace that rates by yes or no. */
export const YesNo: Story = {
	decorators: [
		withApi(ratingRoutes({ kind: "ready", rating: { kind: "yes-no", explainUpTo: 0 }, mine: null })),
		withPortalContext(),
	],
};

/** A reader who has not signed in: the row is one line, with no scale. */
export const Guest: Story = {
	decorators: [withApi(ratingRoutes({ kind: "guest" })), withPortalContext()],
};

/** The catalog turned the rating off: nothing is drawn. */
export const CatalogSwitchedOff: Story = {
	decorators: [
		withApi(ratingRoutes({ kind: "ready", rating: SCALE, mine: null })),
		withPortalContext({ portal: { rating: false } }),
	],
};
