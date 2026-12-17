import type { IconCode } from "@components/Atoms/Icon/LucideIcon";
import type { ArticleProviderType } from "@ext/articleProvider/logic/ArticleProvider";
import type { DiffFlattenTreeAnyItem } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import t from "@ext/localization/locale/translate";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import type { TreeItem } from "@ui-kit/Tree";

const STATUS_COLORS: Partial<Record<FileStatus, string>> = {
	[FileStatus.new]: "var(--color-status-new)",
	[FileStatus.delete]: "var(--color-status-deleted)",
	[FileStatus.modified]: "var(--color-status-modified)",
	[FileStatus.rename]: "var(--color-status-rename)",
	[FileStatus.conflict]: "hsl(var(--status-warning))",
};

export interface DiffTreeItem extends TreeItem {
	title: string;
	variant: "item" | "group";
	entry: DiffFlattenTreeAnyItem;
	icon?: IconCode;
	accentColor?: string;
	/** A row of service files (catalog settings, merge request): shown dimmer than articles. */
	isService?: boolean;
	children?: DiffTreeItem[];
}

export type DiffTreeItems = {
	items: DiffTreeItem[];
	entriesById: Map<string, DiffFlattenTreeAnyItem>;
};

const getEntryId = (entry: DiffFlattenTreeAnyItem, index: number) =>
	entry.type === "node" ? `node:${entry.logicpath}:${index}` : entry.filepath.new;

const withConflictStatus = (
	entry: DiffFlattenTreeAnyItem,
	conflictPaths: ReadonlySet<string>,
): DiffFlattenTreeAnyItem => {
	if (entry.type === "node" || (!conflictPaths.has(entry.filepath.new) && !conflictPaths.has(entry.filepath.old)))
		return entry;

	return { ...entry, overview: { ...entry.overview, status: FileStatus.conflict } };
};

const PROVIDER_TITLE = {
	agentSkill: "agent.skills.name",
	fragment: "fragments",
	inbox: "inbox.name",
	prompt: "ai.ai-prompts",
	template: "template.name",
} satisfies Record<ArticleProviderType, Parameters<typeof t>[0]>;

const toTreeItem = (entry: DiffFlattenTreeAnyItem, id: string): DiffTreeItem => {
	if (entry.type === "node")
		return {
			id,
			title: entry.provider
				? t(PROVIDER_TITLE[entry.provider])
				: entry.breadcrumbs.map((breadcrumb) => breadcrumb.name).join(" / "),
			variant: "group",
			entry,
		};

	return {
		id,
		title: entry.name,
		variant: "item",
		entry,
		icon: entry.type === "resource" ? (entry.icon as IconCode) : undefined,
		accentColor: STATUS_COLORS[entry.overview.status],
		isService: entry.type === "resource" && entry.isService,
	};
};

/** The row the service rows start with when content rows stand above it: the list puts a gap before it. */
export const serviceRowsStartId = (items: DiffTreeItem[]): string | undefined => {
	const index = items.findIndex((item) => item.isService);
	return index > 0 ? items[index].id : undefined;
};

/** Turns flat diff entries carrying their own `indent` into nested tree items. */
export const buildDiffTreeItems = (
	entries: DiffFlattenTreeAnyItem[],
	conflictPaths: ReadonlySet<string> = new Set(),
): DiffTreeItems => {
	const items: DiffTreeItem[] = [];
	const entriesById = new Map<string, DiffFlattenTreeAnyItem>();
	const parents: { indent: number; item: DiffTreeItem }[] = [];

	entries.forEach((sourceEntry, index) => {
		const entry = withConflictStatus(sourceEntry, conflictPaths);
		if (entry.type === "node" && !entry.hasChilds) return;

		const id = getEntryId(entry, index);
		const item = toTreeItem(entry, id);
		entriesById.set(id, entry);

		while (parents.length > 0 && parents[parents.length - 1].indent >= entry.indent) parents.pop();

		const parent = parents[parents.length - 1]?.item;
		if (parent) parent.children = [...(parent.children ?? []), item];
		else items.push(item);

		parents.push({ indent: entry.indent, item });
	});

	return { items, entriesById };
};
