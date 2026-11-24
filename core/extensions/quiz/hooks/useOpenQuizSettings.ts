import { ItemType } from "@core/FileStructue/Item/ItemType";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import { useArticlePropsStore } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import { useItemLinks } from "@core-ui/stores/ItemLinksStore/ItemLinksStore.provider";
import getArticleItemLink from "@ext/article/LinkCreator/logic/getArticleItemLink";
import type PropsEditor from "@ext/item/actions/propsEditor/components/PropsEditor";
import type { CategoryLink, ItemLink } from "@ext/navigation/NavigationLinks";
import { type ComponentProps, useState } from "react";

export const useCurrentItemLink = () => {
	const path = useArticlePropsStore((state) => state.data.ref.path);
	const itemLinks = useItemLinks();
	return getArticleItemLink(itemLinks, path) ?? null;
};

export const useOpenQuizSettings = (initialLink: ItemLink) => {
	const [itemLink, setItemLink] = useState(initialLink);
	const isCategory = itemLink.type === ItemType.category && (itemLink as CategoryLink).items.length > 0;
	return () =>
		ModalToOpenService.setValue<ComponentProps<typeof PropsEditor>>(ModalToOpen.ItemPropsEditor, {
			itemLink,
			setItemLink,
			isCategory,
			initialTab: "quiz",
			onClose: () => ModalToOpenService.resetValue(),
		});
};
