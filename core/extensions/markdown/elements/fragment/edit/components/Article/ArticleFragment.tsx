import { useRouter } from "@core/Api/useRouter";
import ResourceService from "@core-ui/ContextServices/ResourceService/ResourceService";
import { useApiUrlCreator, useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import BaseArticleView from "@ext/articleProvider/components/BaseArticleView";
import type { ProviderItemProps } from "@ext/articleProvider/models/types";
import t from "@ext/localization/locale/translate";
import { FRAGMENTS_PANEL_ID } from "@ext/markdown/elements/fragment/edit/components/FragmentsPanel/types/constants";
import FragmentUpdateService from "@ext/markdown/elements/fragment/edit/components/FragmentUpdateService";
import FragmentService from "@ext/markdown/elements/fragment/edit/components/Tab/FragmentService";
import { updateFragmentItem } from "@ext/markdown/elements/fragment/edit/logic/updateFragmentItem";
import { Placeholder } from "@ext/markdown/elements/placeholder/placeholder";
import NavigationEvents from "@ext/navigation/NavigationEvents";
import type { JSONContent } from "@tiptap/core";
import { useEffect } from "react";

const ArticleFragment = ({ item }: { item: ProviderItemProps }) => {
	const { fragments } = FragmentService.value;
	const apiUrlCreator = useApiUrlCreator();
	const getApiUrlCreator = useGetApiUrlCreator();
	const router = useRouter();

	useEffect(() => {
		const apiUrlCreator = getApiUrlCreator();
		const close = async (refresh: boolean) => {
			await FragmentUpdateService.updateContent(item.id, apiUrlCreator);
			FragmentService.closeItem({ refresh });
		};

		// A click does not wait for its listeners, so it is held until the fragment reaches the articles that
		// show it. Creating and deleting wait, then go on by themselves: a deletion to the article that is left.
		const clickToken = NavigationEvents.on("item-click", async ({ path, isCurrentLink, mutable }) => {
			mutable.preventGoto = true;
			await close(isCurrentLink);
			await router.pushPath(path, undefined, { keepSticky: true });
		});
		const createToken = NavigationEvents.on("item-create", () => close(false));
		const deleteToken = NavigationEvents.on("item-delete", () => close(false));

		return () => {
			NavigationEvents.off(clickToken);
			NavigationEvents.off(createToken);
			NavigationEvents.off(deleteToken);
		};
	}, [item.id, router.pushPath, getApiUrlCreator]);

	const updateContent = (id: string, content: JSONContent, title: string) => {
		const fragment = fragments.get(id);
		if (!fragment) return;
		const updatedFragment = updateFragmentItem(fragment, content, title);

		FragmentService.setItems(
			Array.from(fragments.values()).map((item) => (item.id === updatedFragment.id ? updatedFragment : item)),
		);
	};

	const onCloseClick = async () => {
		await FragmentUpdateService.updateContent(item.id, apiUrlCreator);
		FragmentService.closeItem();
	};

	return (
		<ResourceService.Provider id={item.id} provider="fragment">
			<BaseArticleView
				breadcrumb={{ panelId: FRAGMENTS_PANEL_ID, title: t("fragments-panel-title") }}
				extensions={[
					Placeholder.configure({
						placeholder: ({ editor, node }) => {
							if (
								editor.state.doc.firstChild.type.name === "paragraph" &&
								editor.state.doc.firstChild === node
							)
								return t("forms.fragment-editor.props.title.name");

							if (
								node.type.name === "paragraph" &&
								editor.state.doc.content.child(1) === node &&
								editor.state.doc.content.childCount === 2
							)
								return t("forms.fragment-editor.props.content.name");
						},
					}),
				]}
				extensionsOptions={{ isTemplateInstance: false, includeResources: true }}
				item={item}
				menuOptions={{ includeResources: true, fileName: item.id, isSmallEditor: true }}
				onCloseClick={onCloseClick}
				onUpdate={updateContent}
				providerType="fragment"
			/>
		</ResourceService.Provider>
	);
};

export default ArticleFragment;
