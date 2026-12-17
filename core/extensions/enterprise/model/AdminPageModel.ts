import AboutPage from "@ext/enterprise/components/admin/settings/about/AboutPage";
import GesAccessTokensComponent from "@ext/enterprise/components/admin/settings/accessTokens/GesAccessTokensComponent";
import ErrorCheckComponent from "@ext/enterprise/components/admin/settings/errorCheck/ErrorCheckComponent";
import FeedbackCommentsComponent from "@ext/enterprise/components/admin/settings/feedback/comments/FeedbackCommentsComponent";
import FeedbackComponent from "@ext/enterprise/components/admin/settings/feedback/FeedbackComponent";
import FeedbackRatingsComponent from "@ext/enterprise/components/admin/settings/feedback/ratings/FeedbackRatingsComponent";
import GroupsComponent from "@ext/enterprise/components/admin/settings/groups/GroupsComponent";
import GuestsComponent from "@ext/enterprise/components/admin/settings/guests/GuestsComponent";
import MailComponent from "@ext/enterprise/components/admin/settings/MailComponent";
import SearchMetricsComponent from "@ext/enterprise/components/admin/settings/metrics/search/SearchMetricsComponent";
import ViewMetricsComponent from "@ext/enterprise/components/admin/settings/metrics/view/ViewMetricsComponent";
import PluginDetailComponent from "@ext/enterprise/components/admin/settings/plugins/PluginDetail/PluginDetailComponent";
import PluginsComponent from "@ext/enterprise/components/admin/settings/plugins/PluginPage/PluginsComponent";
import QuizComponent from "@ext/enterprise/components/admin/settings/quiz/QuizComponent";
import ReposComponent from "@ext/enterprise/components/admin/settings/resources/ReposComponent";
import SearchComponent from "@ext/enterprise/components/admin/settings/search/SearchComponent";
import StyleGuideComponent from "@ext/enterprise/components/admin/settings/styleGuide/StyleGuideComponent";
import UsersComponent from "@ext/enterprise/components/admin/settings/users/UsersComponent";
import WorkspaceComponent from "@ext/enterprise/components/admin/settings/workspace/WorkspaceComponent";
import type { LoadableTab } from "@ext/enterprise/types/EnterpriseAdmin";
import { Page } from "@ext/enterprise/types/Page";
import type { TranslationKey } from "@ext/localization/locale/translate";
import type { ComponentType } from "react";

export type PageLoaders = {
	ensureLoaded: (tab: LoadableTab, force?: boolean) => Promise<void>;
};

interface BaseAdminPageDescriptor {
	page: Page;
	icon: string;
	fullscreen?: boolean;
	/** A report: it reads in the window and opens in full from there. */
	expandable?: boolean;
	/** The documentation article the page header links to. */
	docsUrl?: TranslationKey;
	component: ComponentType;
	loader: (loaders: PageLoaders) => Promise<void>;
}

export interface AdminSinglePageDescriptor extends BaseAdminPageDescriptor {
	type: "single";
}

export interface AdminGroupPageDescriptor extends BaseAdminPageDescriptor {
	type: "group";
	children: AdminPageDescriptor[];
	// When set, clicking the group in the sidebar navigates to this child instead of the group's own page.
	defaultChildPage?: Page;
}

export type AdminPageDescriptor = AdminSinglePageDescriptor | AdminGroupPageDescriptor;

export const getGroupTargetPage = (model: AdminGroupPageDescriptor): Page => model.defaultChildPage ?? model.page;

const membersLoader: BaseAdminPageDescriptor["loader"] = async ({ ensureLoaded }) => {
	await Promise.all([
		ensureLoaded("editors"),
		ensureLoaded("groups"),
		ensureLoaded("resources"),
		ensureLoaded("guests"),
		ensureLoaded("workspace"),
	]);
};

const viewMetricsDescriptor: AdminSinglePageDescriptor = {
	type: "single",
	page: Page.VIEW_METRICS,
	icon: "eye",
	expandable: true,
	component: ViewMetricsComponent,
	loader: async ({ ensureLoaded }) => {
		await ensureLoaded("metrics");
	},
};

const searchMetricsDescriptor: AdminSinglePageDescriptor = {
	type: "single",
	page: Page.SEARCH_METRICS,
	icon: "search",
	expandable: true,
	component: SearchMetricsComponent,
	loader: async ({ ensureLoaded }) => {
		await Promise.all([ensureLoaded("metrics"), ensureLoaded("searchMetrics")]);
	},
};

const feedbackRatingsDescriptor: AdminSinglePageDescriptor = {
	type: "single",
	page: Page.FEEDBACK_RATINGS,
	icon: "star",
	component: FeedbackRatingsComponent,
	loader: async ({ ensureLoaded }) => {
		await ensureLoaded("feedback");
	},
};

const feedbackCommentsDescriptor: AdminSinglePageDescriptor = {
	type: "single",
	page: Page.FEEDBACK_COMMENTS,
	icon: "message-square",
	component: FeedbackCommentsComponent,
	loader: async ({ ensureLoaded }) => {
		await ensureLoaded("feedback");
	},
};

export const pluginsPageDescriptor: AdminSinglePageDescriptor = {
	type: "single",
	page: Page.PLUGINS,
	icon: "package",
	component: PluginsComponent,
	loader: async ({ ensureLoaded }) => {
		await Promise.all([
			ensureLoaded("plugins"),
			ensureLoaded("styleGuide"),
			ensureLoaded("quiz"),
			ensureLoaded("scheduledPublish"),
		]);
	},
};

export const adminPageDescriptors: Record<Page, AdminPageDescriptor> = {
	[Page.WORKSPACE]: {
		type: "single",
		page: Page.WORKSPACE,
		icon: "layers",
		component: WorkspaceComponent,
		loader: async ({ ensureLoaded }) => {
			await Promise.all([ensureLoaded("workspace"), ensureLoaded("resources"), ensureLoaded("groups")]);
		},
	},
	[Page.USERS]: {
		type: "single",
		page: Page.USERS,
		icon: "user",
		fullscreen: true,
		component: UsersComponent,
		loader: membersLoader,
	},
	[Page.GROUPS]: {
		type: "single",
		page: Page.GROUPS,
		icon: "users",
		fullscreen: true,
		component: GroupsComponent,
		loader: membersLoader,
	},
	[Page.RESOURCES]: {
		type: "single",
		page: Page.RESOURCES,
		icon: "git-branch",
		fullscreen: true,
		component: ReposComponent,
		loader: membersLoader,
	},
	[Page.MAIL]: {
		type: "single",
		page: Page.MAIL,
		icon: "mail",
		component: MailComponent,
		loader: async ({ ensureLoaded }) => {
			await ensureLoaded("mail");
		},
	},
	[Page.ERROR_CHECK]: {
		type: "single",
		page: Page.ERROR_CHECK,
		icon: "heart-pulse",
		component: ErrorCheckComponent,
		loader: async ({ ensureLoaded }) => {
			await ensureLoaded("errorCheck");
		},
	},
	[Page.GUESTS]: {
		type: "single",
		page: Page.GUESTS,
		icon: "book-user",
		component: GuestsComponent,
		loader: membersLoader,
	},
	[Page.SEARCH]: {
		type: "single",
		page: Page.SEARCH,
		icon: "search",
		component: SearchComponent,
		loader: async ({ ensureLoaded }) => {
			await ensureLoaded("search");
		},
	},
	[Page.STYLEGUIDE]: {
		type: "single",
		page: Page.STYLEGUIDE,
		icon: "palette",
		component: StyleGuideComponent,
		loader: async ({ ensureLoaded }) => {
			await ensureLoaded("styleGuide");
		},
	},
	[Page.QUIZ]: {
		type: "single",
		page: Page.QUIZ,
		icon: "help-circle",
		fullscreen: true,
		expandable: true,
		component: QuizComponent,
		loader: async ({ ensureLoaded }) => {
			await ensureLoaded("quiz");
		},
	},
	[Page.FEEDBACK]: {
		type: "group",
		page: Page.FEEDBACK,
		icon: "message-square",
		docsUrl: "enterprise.admin.feedback.docs-url",
		component: FeedbackComponent,
		loader: async ({ ensureLoaded }) => {
			await ensureLoaded("feedback");
		},
		children: [feedbackRatingsDescriptor, feedbackCommentsDescriptor],
	},
	[Page.FEEDBACK_RATINGS]: feedbackRatingsDescriptor,
	[Page.FEEDBACK_COMMENTS]: feedbackCommentsDescriptor,
	[Page.METRICS]: {
		type: "group",
		page: Page.METRICS,
		defaultChildPage: Page.VIEW_METRICS,
		icon: "chart-bar",
		component: ViewMetricsComponent,
		loader: viewMetricsDescriptor.loader,
		children: [viewMetricsDescriptor, searchMetricsDescriptor],
	},
	[Page.VIEW_METRICS]: viewMetricsDescriptor,
	[Page.SEARCH_METRICS]: searchMetricsDescriptor,
	[Page.PLUGINS]: pluginsPageDescriptor,
	[Page.PLUGIN_DETAIL]: {
		type: "single",
		page: Page.PLUGIN_DETAIL,
		icon: "package",
		component: PluginDetailComponent,
		loader: async ({ ensureLoaded }) => {
			await ensureLoaded("plugins");
		},
	},
	[Page.ACCESS_TOKENS]: {
		type: "single",
		page: Page.ACCESS_TOKENS,
		icon: "key-round",
		component: GesAccessTokensComponent,
		loader: async () => {},
	},
	[Page.ABOUT]: {
		type: "single",
		page: Page.ABOUT,
		icon: "info",
		component: AboutPage,
		loader: async () => {},
	},
};

export type AdminSidebarSection =
	| { kind: "pages"; label?: TranslationKey; items: AdminPageDescriptor[] }
	| { kind: "plugin-pages"; label: TranslationKey };

export const sidebarSections: AdminSidebarSection[] = [
	{ kind: "pages", items: [adminPageDescriptors[Page.WORKSPACE]] },
	{
		kind: "pages",
		label: "enterprise.admin.sidebar-groups.access",
		items: [
			adminPageDescriptors[Page.RESOURCES],
			adminPageDescriptors[Page.USERS],
			adminPageDescriptors[Page.GROUPS],
			adminPageDescriptors[Page.GUESTS],
			adminPageDescriptors[Page.ACCESS_TOKENS],
		],
	},
	{
		kind: "pages",
		label: "enterprise.admin.sidebar-groups.content",
		items: [
			adminPageDescriptors[Page.ERROR_CHECK],
			adminPageDescriptors[Page.SEARCH],
			adminPageDescriptors[Page.METRICS],
			adminPageDescriptors[Page.FEEDBACK],
		],
	},
	{ kind: "plugin-pages", label: "enterprise.admin.sidebar-groups.modules" },
	{
		kind: "pages",
		label: "enterprise.admin.sidebar-groups.system",
		items: [adminPageDescriptors[Page.MAIL], pluginsPageDescriptor, adminPageDescriptors[Page.ABOUT]],
	},
];
