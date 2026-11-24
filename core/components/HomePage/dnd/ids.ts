import type { HomeItemKind } from "../utils/homeLayoutTypes";

export const CARD_ID_PREFIX = "card:";
export const FOLDER_ID_PREFIX = "folder:";
export const WIDGET_ID_PREFIX = "widget:";
export const GROUP_ID_PREFIX = "group:";

export const cardId = (name: string) => `${CARD_ID_PREFIX}${name}`;
export const folderId = (id: string) => `${FOLDER_ID_PREFIX}${id}`;
export const widgetId = (id: string) => `${WIDGET_ID_PREFIX}${id}`;

export type ItemKind = "card" | "folder" | "widget";

/** Catalogs and folders: the only items a dragged catalog merges into. */
export type CardKind = "card" | "folder";

const PREFIX_BY_KIND: Record<ItemKind, string> = {
	card: CARD_ID_PREFIX,
	folder: FOLDER_ID_PREFIX,
	widget: WIDGET_ID_PREFIX,
};

export const itemKind = (id: string): ItemKind | null =>
	(Object.keys(PREFIX_BY_KIND) as ItemKind[]).find((kind) => id.startsWith(PREFIX_BY_KIND[kind])) ?? null;

export const rawIdOf = (id: string, kind: ItemKind) => id.slice(PREFIX_BY_KIND[kind].length);

const HOME_KIND: Record<ItemKind, HomeItemKind> = {
	card: "catalog",
	folder: "folder",
	widget: "widget",
};

export const toHomeItemKind = (kind: ItemKind): HomeItemKind => HOME_KIND[kind];

export const isCardKind = (kind: ItemKind | null): kind is CardKind => kind === "card" || kind === "folder";
