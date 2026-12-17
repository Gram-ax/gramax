import { type CatalogErrorGroupKey, CatalogErrorGroups } from "@core/FileStructue/Catalog/CatalogErrorGroups";
import { Page } from "@ext/enterprise/types/Page";
import type { TranslationKey } from "@ext/localization/locale/translate";
import type { SettingDefinition } from "@ext/settings/components/shared";

const FIELD_SETTINGS = {
	"workspace.name": {
		location: Page.WORKSPACE,
		title: "enterprise.admin.workspace.workspace-name",
		description: "enterprise.admin.workspace.workspace-name-description",
	},
	"workspace.source-url": {
		location: Page.WORKSPACE,
		title: "enterprise.admin.workspace.source-url",
		description: "enterprise.admin.workspace.source-url-description",
	},
	"workspace.source-type": { location: Page.WORKSPACE, title: "enterprise.admin.workspace.source-type" },
	"workspace.default-group": {
		location: Page.WORKSPACE,
		title: "enterprise.admin.workspace.default-group.title",
		description: "enterprise.admin.workspace.default-group.description",
	},
	"workspace.lfs.auto": {
		location: Page.WORKSPACE,
		title: "forms.catalog-edit-props.props.lfs.auto.name",
		description: "forms.catalog-edit-props.props.lfs.auto.description",
	},
	"workspace.lfs.exclude": {
		location: Page.WORKSPACE,
		title: "forms.catalog-edit-props.props.lfs.exclude.name",
		description: "forms.catalog-edit-props.props.lfs.exclude.description",
	},
	"workspace.lfs.patterns": {
		location: Page.WORKSPACE,
		title: "forms.catalog-edit-props.props.lfs.patterns.name",
		description: "workspace.lfs-section-description",
	},
	"workspace.logo-light": { location: Page.WORKSPACE, title: "file-input.logo-light" },
	"workspace.logo-dark": { location: Page.WORKSPACE, title: "file-input.logo-dark" },
	"workspace.css": { location: Page.WORKSPACE, title: "workspace.css-style" },
	"workspace.templates.word": {
		location: Page.WORKSPACE,
		title: "enterprise.admin.workspace.templates.word.title",
		description: "enterprise.admin.workspace.templates.word.description",
	},
	"workspace.templates.pdf": {
		location: Page.WORKSPACE,
		title: "enterprise.admin.workspace.templates.pdf.title",
		description: "enterprise.admin.workspace.templates.pdf.description",
	},
	"mail.sender": {
		location: Page.MAIL,
		title: "enterprise.admin.mail.sender-address",
		description: "enterprise.admin.mail.sender-description",
	},
	"mail.smtp.host": { location: Page.MAIL, title: "enterprise.admin.mail.host" },
	"mail.smtp.port": {
		location: Page.MAIL,
		title: "enterprise.admin.mail.port",
		description: "enterprise.admin.mail.port-description",
	},
	"mail.smtp.user": {
		location: Page.MAIL,
		title: "enterprise.admin.mail.login",
		description: "enterprise.admin.mail.login-description",
	},
	"mail.smtp.password": { location: Page.MAIL, title: "enterprise.admin.mail.password" },
	"search.suggestions": {
		location: Page.SEARCH,
		title: "enterprise.admin.search-settings.suggestions",
		description: "enterprise.admin.search-settings.suggestions-description",
	},
	"search.synonyms": {
		location: Page.SEARCH,
		title: "enterprise.admin.search-settings.synonyms",
		description: "enterprise.admin.synonyms.description",
	},
	"search.suggestions.limit": {
		location: Page.SEARCH,
		title: "enterprise.admin.search-settings.limit",
		description: "enterprise.admin.search-settings.limit-description",
	},
	"search.suggestions.minUsers": {
		location: Page.SEARCH,
		title: "enterprise.admin.search-settings.min-users",
		description: "enterprise.admin.search-settings.min-users-description",
	},
	"search.suggestions.days": {
		location: Page.SEARCH,
		title: "enterprise.admin.search-settings.days",
		description: "enterprise.admin.search-settings.days-description",
	},
	"feedback.rating.yes-no": {
		location: Page.FEEDBACK,
		title: "enterprise.admin.feedback.rating.yes-no",
		description: "enterprise.admin.feedback.rating.yes-no-description",
	},
	"feedback.rating.explain-up-to": {
		location: Page.FEEDBACK,
		title: "enterprise.admin.feedback.rating.explain-up-to",
		description: "enterprise.admin.feedback.rating.explain-up-to-description",
	},
	"feedback.rating.explain-at-no": {
		location: Page.FEEDBACK,
		title: "enterprise.admin.feedback.rating.explain-at-no",
		description: "enterprise.admin.feedback.rating.explain-at-no-description",
	},
	"guests.otp": {
		location: Page.GUESTS,
		title: "enterprise.admin.guests.otp-enabled",
		description: "enterprise.admin.guests.otp-description",
	},
	"guests.session-duration": {
		location: Page.GUESTS,
		title: "enterprise.admin.guests.session-duration-hours",
		description: "enterprise.admin.guests.session-duration-description",
	},
	"guests.whitelist": { location: Page.GUESTS, title: "enterprise.admin.guests.whitelist-enabled" },
	"license.status": { location: Page.ABOUT, title: "enterprise.admin.license.status" },
	"license.expiration-date": { location: Page.ABOUT, title: "enterprise.admin.license.expiration-date" },
	"license.occupied-editors": {
		location: Page.ABOUT,
		title: "enterprise.admin.license.occupied-editors",
	},
} as const satisfies Record<string, SettingDefinition<Page>>;

export const SEARCHABLE_PAGES = [
	Page.WORKSPACE,
	Page.RESOURCES,
	Page.USERS,
	Page.GROUPS,
	Page.GUESTS,
	Page.ACCESS_TOKENS,
	Page.ERROR_CHECK,
	Page.SEARCH,
	Page.METRICS,
	Page.VIEW_METRICS,
	Page.SEARCH_METRICS,
	Page.FEEDBACK,
	Page.FEEDBACK_RATINGS,
	Page.FEEDBACK_COMMENTS,
	Page.MAIL,
	Page.PLUGINS,
	Page.ABOUT,
] as const;

type SearchablePage = (typeof SEARCHABLE_PAGES)[number];

export type AdminFieldSettingId = keyof typeof FIELD_SETTINGS;
export type ErrorCheckSettingId = `errorCheck.${CatalogErrorGroupKey}`;
export type AdminPageSettingId = `page:${SearchablePage}`;
export type AdminSettingId = AdminFieldSettingId | ErrorCheckSettingId | AdminPageSettingId;

export const errorCheckSettingId = (group: CatalogErrorGroupKey): ErrorCheckSettingId => `errorCheck.${group}`;

export const isPageSettingId = (id: AdminSettingId): id is AdminPageSettingId => id.startsWith("page:");

const errorCheckSettings = Object.fromEntries(
	(Object.keys(CatalogErrorGroups) as CatalogErrorGroupKey[]).map((group) => [
		errorCheckSettingId(group),
		{
			location: Page.ERROR_CHECK,
			title: `check-${group}` as TranslationKey,
			description: `check-${group}-rule` as TranslationKey,
		},
	]),
) as Record<ErrorCheckSettingId, SettingDefinition<Page>>;

const PAGE_KEYWORDS: Partial<Record<SearchablePage, string[]>> = {
	[Page.PLUGINS]: ["модули", "плагины", "загрузить", "modules", "plugins", "upload"],
};

const pageSetting = (page: SearchablePage): SettingDefinition<Page> => ({
	location: page,
	title: `enterprise.admin.pages.${page}` as TranslationKey,
	keywords: PAGE_KEYWORDS[page],
});

const pageSettings = Object.fromEntries(SEARCHABLE_PAGES.map((page) => [`page:${page}`, pageSetting(page)])) as Record<
	AdminPageSettingId,
	SettingDefinition<Page>
>;

export const ADMIN_SETTINGS: Record<AdminSettingId, SettingDefinition<Page>> = {
	...pageSettings,
	...FIELD_SETTINGS,
	...errorCheckSettings,
};
