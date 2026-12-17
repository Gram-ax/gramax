import type { Event, EventArgs } from "@core/Event/EventEmitter";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type { Category } from "@core/FileStructue/Category/Category";
import type { Item, UpdateItemProps } from "@core/FileStructue/Item/Item";
import type { ItemRef } from "@core/FileStructue/Item/ItemRef";

/** How the items deleted along with one go -- its language versions: with their files, not past them. */
export type DeleteAlong = (ref: ItemRef) => Promise<void>;

import type { MakeResourceUpdater } from "@core/Resource/ResourceUpdaterFactory";
import type { GitVersionRange } from "@ext/git/core/model/GitVersion";
import type { RepositoryEvents } from "@ext/git/core/Repository/Repository";
import type RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import type UserInfo from "@ext/security/logic/User/UserInfo";
import type { ItemRefStatus, ItemStatus } from "@ext/Watchers/model/ItemStatus";

export type CatalogItemsUpdated = {
	catalog: Catalog;
	items: ItemStatus[];
};

export type CatalogFilesUpdated = {
	catalog: Catalog;
	items: ItemRefStatus[];
	/** Set when the files were changed by git moving between two versions: sync, checkout, merge. */
	versions?: GitVersionRange;
};

export type CatalogRename = { name: string; release?: () => Promise<Catalog | undefined>; registered?: Catalog };

export type CatalogUpdate = { rename?: CatalogRename; filesChanged?: boolean };

type CatalogEvents = Event<"update", { catalog: Catalog } & CatalogUpdate> &
	Event<"catalog-read", { catalog: Catalog }> &
	/** An item joined this catalog's tree: built for it, or taken over from the catalog it was rebuilt into. */
	Event<"item-attached", { catalog: Catalog; item: Item }> &
	Event<"item-order-updated", { catalog: Catalog; item: Item }> &
	Event<"resolve-category", { catalog: Catalog; mutableCategory: { category: Category } }> &
	Event<"files-changed", CatalogFilesUpdated> &
	Event<"before-set-name", { catalog: Catalog; mutableName: CatalogRename }> &
	Event<"set-name", { catalog: Catalog; prev: string }> &
	Event<
		"item-moved",
		{
			catalog: Catalog;
			from: ItemRef;
			to: ItemRef;
			makeResourceUpdater: MakeResourceUpdater;
			rp?: RepositoryProvider;
			innerRefs: ItemRef[];
		}
	> &
	Event<"item-deleted", { catalog: Catalog; ref: ItemRef; deleteAlong?: DeleteAlong }> &
	Event<
		"item-created",
		{ catalog: Catalog; makeResourceUpdater: MakeResourceUpdater; parentRef?: ItemRef; fileName?: string }
	> &
	Event<
		"item-props-updated",
		{
			catalog: Catalog;
			item: Item;
			ref: ItemRef;
			props: UpdateItemProps;
			makeResourceUpdater: MakeResourceUpdater;
		}
	> &
	Event<"repository-set", { catalog: Catalog }> &
	Event<"author-resolved", { catalog: Catalog; user: UserInfo }> &
	Event<"merge", { catalog: Catalog } & EventArgs<RepositoryEvents, "merge">> &
	Event<"sync", { catalog: Catalog } & EventArgs<RepositoryEvents, "sync">> &
	Event<"checkout", { catalog: Catalog } & EventArgs<RepositoryEvents, "checkout">> &
	Event<"reset", { catalog: Catalog }>;

export default CatalogEvents;
