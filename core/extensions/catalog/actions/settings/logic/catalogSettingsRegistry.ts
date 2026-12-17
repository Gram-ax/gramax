import type { SettingsTab } from "@ext/catalog/actions/settings/logic/catalogSettingsTabs";
import type { ObjectNotificationTab } from "@ext/enterprise/notifications/subscriptions/objectNotificationsTab";
import type { SettingDefinition } from "@ext/settings/components/shared";

export const CATALOG_SETTINGS = {
	title: {
		location: "general",
		title: "forms.catalog-edit-props.props.title.name",
		description: "forms.catalog-edit-props.props.title.description",
		keywords: ["имя", "name"],
	},
	description: {
		location: "general",
		title: "forms.catalog-edit-props.props.description.name",
		description: "forms.catalog-edit-props.props.description.description",
	},
	style: {
		location: "general",
		title: "forms.catalog-edit-props.props.style.name",
		description: "forms.catalog-edit-props.props.style.description",
		keywords: ["цвет", "color", "карточка", "card"],
	},
	"logo.light": {
		location: "general",
		title: "workspace.logo",
		description: "file-input.both-themes-if-no-dark",
		keywords: ["иконка", "icon", "emoji", "logo"],
	},
	"logo.dark": {
		location: "general",
		title: "file-input.use-dark-logo",
		keywords: ["темная тема", "dark theme", "logo"],
	},
	"logo.dark-file": {
		location: "general",
		title: "file-input.logo-dark",
		description: "file-input.dark-theme-only",
	},
	preview: {
		location: "general",
		title: "forms.catalog-edit-props.props.preview.name",
		keywords: ["карточка", "card", "preview"],
	},
	url: {
		location: "storage",
		title: "forms.catalog-edit-props.props.url.name",
		description: "forms.catalog-edit-props.props.url.description",
		keywords: ["репозиторий", "repository", "git", "url"],
	},
	docroot: {
		location: "storage",
		title: "forms.catalog-edit-props.props.docroot.name",
		description: "forms.catalog-edit-props.props.docroot.description",
		keywords: ["папка", "folder", "docroot"],
	},
	language: {
		location: "language",
		title: "forms.catalog-edit-props.props.language.name",
		description: "forms.catalog-edit-props.props.language.description",
		keywords: ["мультиязычность", "multilanguage", "language"],
	},
	versions: {
		location: "language",
		title: "forms.catalog-edit-props.props.versions.name",
		description: "forms.catalog-edit-props.props.versions.description",
		keywords: ["ветки", "теги", "branches", "tags", "versions"],
	},
	icons: {
		location: "icons",
		title: "forms.catalog-edit-props.props.icons.name",
		description: "forms.catalog-edit-props.props.icons.description",
		keywords: ["svg", "icons"],
	},
	syntax: {
		location: "advanced",
		title: "forms.catalog-extended-edit-props.props.syntax.name",
		description: "forms.catalog-extended-edit-props.props.syntax.description",
		keywords: ["markdown", "формат", "format", "syntax"],
	},
	reformat: {
		location: "advanced",
		title: "forms.catalog-extended-edit-props.props.reformat.name",
		description: "forms.catalog-extended-edit-props.props.reformat.description",
		keywords: ["разметка", "markup", "reformat"],
	},
	"lfs.auto": {
		location: "lfs",
		title: "forms.catalog-edit-props.props.lfs.auto.name",
		description: "forms.catalog-edit-props.props.lfs.auto.description",
		keywords: ["lfs", "вложения", "attachments", "маски", "patterns", "исключения", "exclude"],
	},
	"lfs.lazy": {
		location: "lfs",
		title: "forms.catalog-edit-props.props.lfs.lazy.name",
		description: "forms.catalog-edit-props.props.lfs.lazy.description",
		keywords: ["lfs", "синхронизация", "sync"],
	},
	"lfs.exclude": {
		location: "lfs",
		title: "forms.catalog-edit-props.props.lfs.exclude.name",
		description: "forms.catalog-edit-props.props.lfs.exclude.description",
		keywords: ["lfs", "маски", "patterns"],
	},
	"lfs.patterns": {
		location: "lfs",
		title: "forms.catalog-edit-props.props.lfs.patterns.name",
		description: "forms.catalog-edit-props.props.lfs.patterns.description",
		keywords: ["lfs", "маски", "patterns"],
	},
	"portal.rating": {
		location: "portal",
		title: "forms.catalog-edit-props.props.portal.rating.name",
		description: "forms.catalog-edit-props.props.portal.rating.description",
		keywords: ["портал", "portal", "оценка", "rating"],
	},
	"portal.comments": {
		location: "portal",
		title: "forms.catalog-edit-props.props.portal.comments.name",
		description: "forms.catalog-edit-props.props.portal.comments.description",
		keywords: ["портал", "portal", "комментарии", "comments"],
	},
	"portal.download": {
		location: "portal",
		title: "forms.catalog-edit-props.props.portal.download.name",
		description: "forms.catalog-edit-props.props.portal.download.description",
		keywords: ["портал", "portal", "скачивание", "экспорт", "download", "export"],
	},
	storageUsage: {
		location: "storageUsage",
		title: "forms.catalog-edit-props.tabs.storageUsage",
		keywords: ["размер", "очистка", "size", "cleanup", "git gc", "lfs prune", "storage"],
	},
} satisfies Record<string, SettingDefinition<SettingsTab>>;

export const CATALOG_SEARCH_SETTINGS = {
	...CATALOG_SETTINGS,
	"page:notifications": {
		location: "notifications",
		title: "notifications.subscriptions.my-subscription",
		description: "notifications.subscriptions.my-subscription-summary",
	},
	"page:notificationSubscribers": {
		location: "notificationSubscribers",
		title: "notifications.subscriptions.subscribers",
		description: "notifications.subscriptions.subscribers-catalog-description",
	},
} satisfies Record<string, SettingDefinition<SettingsTab | ObjectNotificationTab>>;

export type CatalogSettingId = keyof typeof CATALOG_SETTINGS;

const CONDITIONAL_CATALOG_SETTINGS = new Set<string>(["logo.dark-file", "lfs.exclude", "lfs.patterns"]);

export const isCatalogSettingSearchable = (id: string) => !CONDITIONAL_CATALOG_SETTINGS.has(id);
