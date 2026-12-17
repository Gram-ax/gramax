import type { ServicesConfig } from "@app/config/AppConfig";
import type { ModuleOptions } from "@ext/enterprise/types/UserSettings";
import type { ErrorCheckConfig } from "@ext/healthcheck/logic/errorCheckLevels";
import type { AppSettings } from "@ext/settings/levels/app-settings";
import type { WorkspaceSettings } from "@ext/settings/levels/workspace-settings";
import type { StoredSettings } from "@ext/settings/logic/types";

export enum WorkspaceView {
	folder = "folder",
	section = "section",
}

export type WorkspaceSection = {
	title: string;
	icon?: string;
	view?: WorkspaceView;
	description?: string;
	catalogs?: string[];
	sections?: Record<string, WorkspaceSection>;
};

export type CatalogLayoutItem = { type: "catalog"; name: string };

export type SectionLayoutItem = {
	type: "section";
	id: string;
	title: string;
	view?: WorkspaceView;
	icon?: string;
	description?: string;
	items: WorkspaceLayoutItem[];
};

/** A widget has no title until one is added from its toolbar. */
export type TitledWidgetProps = { title?: string };

/** Portable article content, independent of a catalog. */
export type ContentNode = {
	type: string;
	attrs?: Record<string, unknown>;
	text?: string;
	marks?: { type: string; attrs?: Record<string, unknown> }[];
	content?: ContentNode[];
};
export type ContentWidgetProps = TitledWidgetProps & {
	/**
	 * The content of `widgets/<id>.md` in the workspace assets, attached for the page and sent back on save.
	 * The layout never stores it; it is absent when that file can't be parsed.
	 */
	document?: ContentNode;
	/** Legacy attachment bytes provided for read-only display until the block is saved as Markdown. */
	resources?: Record<string, string>;
};
export type HtmlWidgetProps = {
	/** Absent when GES Cloud could not read the stored object. */
	html?: string;
};

/** Place of a shared-view widget in the personal view; its content and size come from the shared view. */
export type SharedWidgetLayoutItem = { type: "shared-widget"; id: string };

type WidgetBase = {
	hash?: string;
	type: "widget";
	id: string;
	w: number;
	h: number;
	/** Set by `resolvePersonalLayout` on a shared-view widget; `parseSections` writes such a widget back as a reference. */
	shared?: true;
};

export type HtmlWidgetLayoutItem = WidgetBase & { widget: "html"; props: HtmlWidgetProps };

export type ContentWidgetLayoutItem = WidgetBase & { widget: "content"; props: ContentWidgetProps };

export type WidgetLayoutItem = ContentWidgetLayoutItem | HtmlWidgetLayoutItem;

export type WorkspaceLayoutItem = CatalogLayoutItem | SectionLayoutItem | WidgetLayoutItem | SharedWidgetLayoutItem;

const KNOWN_WIDGETS: Record<WidgetLayoutItem["widget"], true> = {
	content: true,
	html: true,
};

export const isCatalogItem = (item: WorkspaceLayoutItem): item is CatalogLayoutItem => item.type === "catalog";
export const isSectionItem = (item: WorkspaceLayoutItem): item is SectionLayoutItem => item.type === "section";
// A kind written by another client version is not a widget here: it is skipped like any unknown layout item.
export const isWidgetItem = (item: WorkspaceLayoutItem): item is WidgetLayoutItem =>
	item.type === "widget" && Object.hasOwn(KNOWN_WIDGETS, item.widget);

export const isSharedWidgetItem = (item: WorkspaceLayoutItem): item is SharedWidgetLayoutItem =>
	item.type === "shared-widget";

export interface WorkspaceLayout {
	items: WorkspaceLayoutItem[];
	personal?: { items: WorkspaceLayoutItem[] };
}

export type WorkspaceSettingsSchema = StoredSettings<typeof WorkspaceSettings>;
export type WorkspaceAppSettingsSchema = StoredSettings<typeof AppSettings>;

/**
 * What a workspace states about LFS. `patterns` are the masks it owns and syncs into every catalog;
 * `auto` and `exclude` are the policy it imposes on the per-catalog auto-add — read through
 * `configLfsPolicy`, which also decides whether this workspace is entitled to impose one.
 */
export type WorkspaceLfsConfig = {
	patterns?: string[];
	auto?: boolean;
	exclude?: string[];
};

export interface WorkspaceConfig {
	name: string;
	id?: string;
	icon?: string | null;
	webEditorUrl?: string;
	layout?: WorkspaceLayout;
	/** @deprecated Use `layout.items`. */
	groups?: Record<string, WorkspaceSection>;
	/** @deprecated Use `layout.items`. */
	sections?: Record<string, WorkspaceSection>;
	/** @deprecated Use `layout.personal.items`. */
	personalSections?: Record<string, WorkspaceSection>;
	services?: ServicesConfig;
	enterprise?: {
		gesUrl?: string;
		lastUpdateDate?: number;
		refreshInterval?: number;
		modules?: ModuleOptions;
		lfs?: WorkspaceLfsConfig;
		/** Plugins hidden until GES can sync them again. "all" means the local inventory could not be verified. */
		pluginSyncFailures?: string[] | "all";
		/** Hash of the shared text blocks last received from GES; files written by an unsaved edit don't change it. */
		widgetsHash?: number;
		widgetResourcesEnabled?: boolean;
		widgetResourceVersions?: Record<string, Record<string, string>>;
	};
	enterpriseCloud?: {
		widgetStorageConfigured?: boolean;
		url?: string;
	};
	/** GitLab path `<group>/<subgroup>/<repo>` of the repository GES assigns to the workspace's tools. */
	toolsRepository?: string;
	/** Level of each «Проверка на ошибки» rule; GES writes it from `error-check.yaml`, without GES it is set by hand. */
	errorCheck?: ErrorCheckConfig;
	git?: {
		lfs?: WorkspaceLfsConfig;
	};
	version?: number;
	settings?: WorkspaceSettingsSchema & WorkspaceAppSettingsSchema;
}

export type WorkspacePath = string;

export type ClientWorkspaceConfig = { path: WorkspacePath } & WorkspaceConfig;
