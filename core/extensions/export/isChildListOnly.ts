import type { Article } from "@core/FileStructue/Article/Article";
import { showsChildLinks } from "@core/FileStructue/Article/parseContent";
import type { Item } from "@core/FileStructue/Item/Item";
import { ItemType } from "@core/FileStructue/Item/ItemType";

/** A category whose only content is its generated list of children; an article's file is not read. */
export const isChildListOnly = async (item: Item) =>
	item.type === ItemType.category && showsChildLinks(item as Article, await (item as Article).getContent());
