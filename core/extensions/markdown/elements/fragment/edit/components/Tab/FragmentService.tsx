import generateUniqueID from "@core/utils/generateUniqueID";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import ArticleViewService from "@core-ui/ContextServices/views/articleView/ArticleViewService";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import type { ProviderContextService, ProviderItemProps } from "@ext/articleProvider/models/types";
import { providerItemOf, registerPublishEntryOpener } from "@ext/git/core/GitPublish/logic/publishEntryOpeners";
import ArticleFragment from "@ext/markdown/elements/fragment/edit/components/Article/ArticleFragment";
import { mergeFragmentItems } from "@ext/markdown/elements/fragment/edit/logic/updateFragmentItem";
import type { FragmentItemProps } from "@ext/markdown/elements/fragment/edit/model/types";
import { createContext, type Dispatch, type SetStateAction, useContext, useMemo, useState } from "react";

export type FragmentContextType = {
	fragments: Map<string, FragmentItemProps>;
	selectedID: string;
};

export const FragmentContext = createContext<FragmentContextType>({
	fragments: new Map(),
	selectedID: null,
});

class FragmentService implements ProviderContextService {
	private _setFragments: Dispatch<SetStateAction<Map<string, FragmentItemProps>>> = () => {};
	private _setSelectedID: (selectedID: string) => void = () => {};
	private _isDocportal: boolean;

	Init = ({ children }: { children: JSX.Element }): JSX.Element => {
		const [fragments, setFragments] = useState<Map<string, FragmentItemProps>>(new Map());
		const [selectedID, setSelectedID] = useState<string>(null);
		const { isDocportal } = usePlatform();

		this._isDocportal = isDocportal;
		this._setFragments = setFragments;
		this._setSelectedID = setSelectedID;

		const value = useMemo(() => ({ fragments, selectedID }), [fragments, selectedID]);
		return <FragmentContext.Provider value={value}>{children}</FragmentContext.Provider>;
	};

	get value(): FragmentContextType {
		return useContext(FragmentContext);
	}

	async fetchItems(apiUrlCreator: ApiUrlCreator) {
		await this._fetchItems(apiUrlCreator);
	}

	async openFetchedItem(apiUrlCreator: ApiUrlCreator, id: string) {
		const fragment = (await this._fetchItems(apiUrlCreator))?.find((item) => item.id === id);
		if (fragment) this.openItem(fragment);
	}

	private async _fetchItems(apiUrlCreator: ApiUrlCreator): Promise<FragmentItemProps[] | undefined> {
		const url = apiUrlCreator.getArticleListInGramaxDir("fragment");
		const res = await FetchService.fetch<FragmentItemProps[]>(url);

		if (!res.ok) return;
		const fragments = await res.json();

		this.setItems(fragments);
		return fragments;
	}

	setItems(fragments: FragmentItemProps[]) {
		this._setFragments((current) => {
			const merged = mergeFragmentItems(Array.from(current.values()), fragments);
			return new Map(merged.map((fragment) => [fragment.id, fragment]));
		});
	}

	closeItem({ refresh = true } = {}) {
		ArticleViewService.setDefaultView();
		if (refresh && !this._isDocportal) refreshPage();
		this._setSelectedID(null);
	}

	openItem(fragment: ProviderItemProps) {
		ArticleViewService.setView(() => <ArticleFragment item={fragment} />);
		this._setSelectedID(fragment.id);
	}

	async addNewFragment(apiUrlCreator: ApiUrlCreator) {
		const uniqueID = generateUniqueID();
		await FetchService.fetch(apiUrlCreator.createFileInGramaxDir(uniqueID, "fragment"));

		const res = await FetchService.fetch<ProviderItemProps[]>(apiUrlCreator.getArticleListInGramaxDir("fragment"));
		if (!res.ok) return;

		const newFragments = await res.json();
		this.setItems(newFragments);

		const addedFragment = newFragments.find((fragment) => fragment.id === uniqueID);
		return addedFragment;
	}
}

const service = new FragmentService();
registerPublishEntryOpener((entry) => {
	const item = providerItemOf(entry, "fragment");
	if (!item) return false;
	service.openItem(item);
	return true;
});

export default service;
