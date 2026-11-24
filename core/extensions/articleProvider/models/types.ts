import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import type { ArticleProviderType } from "@ext/articleProvider/logic/ArticleProvider";

export type ItemID = string;

export type ProviderItemRef = { id: ItemID; type: ArticleProviderType };

export type ProviderItemProps = {
	id: ItemID;
	title: string;
	/** In the repository; an item named by a link or a markup id has none until the list is read. */
	path?: string;
	/** Both versions still live in the file: using it would carry git's markers into the article. */
	hasConflict?: boolean;
};

export interface ProviderContextService {
	Init: (props: { children: JSX.Element }) => JSX.Element;
	fetchItems(apiUrlCreator: ApiUrlCreator): Promise<void>;
	openItem(item: ProviderItemProps): void;
	closeItem(options?: { refresh?: boolean }): void;
}
