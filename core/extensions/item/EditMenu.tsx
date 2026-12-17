import { ItemType } from "@core/FileStructue/Item/ItemType";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { useArticlePropsStore } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import BugsnagTrigger from "@ext/bugsnag/components/BugsnagTrigger";
import { useHasObjectNotifications } from "@ext/enterprise/notifications/subscriptions/objectNotificationsTab";
import { SubscriptionMenuItem } from "@ext/enterprise/notifications/subscriptions/SubscriptionMenuItem";
import { ArticleRevisionTrigger } from "@ext/git/actions/Revisions/components/ArticleRevisionTrigger";
import { CopyArticleLinkTrigger } from "@ext/item/actions/CopyArticleLinkTrigger";
import { DeleteItemTrigger } from "@ext/item/actions/DeleteArticleTrigger";
import { SearchInScopeTrigger } from "@ext/item/actions/SearchInScopeTrigger";
import t from "@ext/localization/locale/translate";
import {
	isReadOnlyGroup,
	isUnnestableArticle,
	useNavigationTreeStore,
} from "@ext/navigation/catalog/SidebarNavigation/store/navigationTreeStore";
import { DropdownMenuLabel, DropdownMenuSeparator } from "@ui-kit/Dropdown";
import React, { type Dispatch, type SetStateAction } from "react";
import type { Environment } from "../../../app/resolveModule/env";
import ShowInExplorer from "../../components/Actions/ShowInExplorer";
import { usePlatform } from "../../ui-logic/hooks/usePlatform";
import ArticleMoveAction from "../article/actions/move/ArticleMoveAction";
import { ArticleFavoriteSettingsButton } from "../enterprise/components/ArticleFavoriteSettingsButton";
import EnterpriseCheckStyleGuide from "../enterprise/components/EnterpriseCheckStyleGuide";
import type { CategoryLink, ItemLink } from "../navigation/NavigationLinks";
import PropsEditorTrigger from "./actions/propsEditor/components/PropsEditorTrigger";

interface EditMenuProps {
	itemLink: ItemLink;
	setItemLink: Dispatch<SetStateAction<ItemLink>>;
	onExpandedChange?: (itemPath: string, expanded: boolean) => void;
	onOpen?: () => void;
	onClose?: () => void;
}

const HeaderLabel: React.FC = () => (
	<DropdownMenuLabel className="text-primary-fg">{t("article.actions.title")}</DropdownMenuLabel>
);

const components: Record<Environment, (props: EditMenuProps) => React.ReactNode> = {
	web: (props) => <AnyEditorEditMenu {...props} />,
	tauri: (props) => <AnyEditorEditMenu {...props} />,
	static: (props) => <ReadonlyEditMenu {...props} />,
	cli: (props) => <ReadonlyEditMenu {...props} />,
	docportal: (props) => <ReadonlyEditMenu {...props} />,
	test: () => null,
};

const EditMenu = React.memo((props: EditMenuProps) => {
	const { environment } = usePlatform();
	return components[environment](props);
});

export default EditMenu;

const isCategoryLink = (itemLink: ItemLink) =>
	itemLink.type === ItemType.category && (itemLink as CategoryLink).items.length > 0;

const ReadonlyEditMenu = ({ itemLink }: EditMenuProps) => {
	const hasNotifications = useHasObjectNotifications();
	const isCategory = isCategoryLink(itemLink);

	if (itemLink.options?.isHasErrorCode) return null;

	return (
		<>
			<HeaderLabel />
			{hasNotifications && (
				<>
					<SubscriptionMenuItem itemRefPath={itemLink.ref.path} />
					<PropsEditorTrigger isCategory={isCategory} itemLink={itemLink} />
					<DropdownMenuSeparator />
				</>
			)}
			<SearchInScopeTrigger isCategory={isCategory} itemLink={itemLink} />
			<ArticleFavoriteSettingsButton itemLinkPath={itemLink.ref.path} />
		</>
	);
};

const AnyEditorEditMenu = (props: EditMenuProps) => {
	const isReadOnly = PageDataContextService.value.conf.isReadOnly;
	const limitedActions = useCatalogPropsStore((state) => !!state.data?.behavior.limitedActions);
	if (isReadOnly) return <ReadonlyEditMenu {...props} />;
	if (limitedActions) return <LimitedEditMenu {...props} />;
	return <EditorEditMenu {...props} />;
};

const LimitedEditMenu = ({ itemLink }: EditMenuProps) => {
	const isReadOnlyItem = useNavigationTreeStore((s) => isReadOnlyGroup(s, itemLink.ref.path));
	if (isReadOnlyItem) return null;
	return (
		<>
			<HeaderLabel />
			<DropdownMenuSeparator />
			<DeleteItemTrigger itemLink={itemLink} />
		</>
	);
};

export const useHasItemActions = (itemLink: ItemLink | null, topLevelLinks: ItemLink[]): boolean => {
	const behavior = useCatalogPropsStore((state) => state.data?.behavior);
	const isTopLevelGroup =
		itemLink?.type === ItemType.category && topLevelLinks.some((link) => link.ref.path === itemLink.ref.path);
	return !(behavior?.limitedActions && behavior.readOnlyTopCategories && isTopLevelGroup);
};

const EditorEditMenu = ({ itemLink, setItemLink, onExpandedChange }: EditMenuProps) => {
	const isCategory = isCategoryLink(itemLink);
	const isLinkToValidArticle = !itemLink.options?.isHasErrorCode;
	const isCurrentItem = useArticlePropsStore((state) => state?.data.ref?.path === itemLink.ref.path);
	// Same rule as the catalog's share item: an unpublished catalog has nothing to link to.
	const hasSource = useCatalogPropsStore((state) => !!state.data?.sourceName);

	const hasNotifications = useHasObjectNotifications();
	const isReadOnlyItem = useNavigationTreeStore((s) => isReadOnlyGroup(s, itemLink.ref.path));
	const isUnnestable = useNavigationTreeStore((s) => isUnnestableArticle(s, itemLink.ref.path));
	const canMove = !isReadOnlyItem && !isUnnestable;
	const { isTauri } = usePlatform();

	return (
		<>
			<HeaderLabel />
			{isLinkToValidArticle && hasNotifications && (
				<SubscriptionMenuItem itemActions={{ onExpandedChange, setItemLink }} itemRefPath={itemLink.ref.path} />
			)}
			{isLinkToValidArticle && (!isReadOnlyItem || hasNotifications) && (
				<PropsEditorTrigger
					isCategory={isCategory}
					itemLink={itemLink}
					onExpandedChange={onExpandedChange}
					setItemLink={setItemLink}
				/>
			)}
			{canMove && <ArticleMoveAction articlePath={itemLink.ref.path} itemLink={itemLink} />}
			{isLinkToValidArticle && <ArticleFavoriteSettingsButton itemLinkPath={itemLink.ref.path} />}
			{isLinkToValidArticle && <SearchInScopeTrigger isCategory={isCategory} itemLink={itemLink} />}
			{isLinkToValidArticle && <DropdownMenuSeparator />}
			{isLinkToValidArticle && hasSource && (
				<>
					<CopyArticleLinkTrigger pathname={itemLink.pathname} />
					<DropdownMenuSeparator />
				</>
			)}
			{isLinkToValidArticle && isCurrentItem && <EnterpriseCheckStyleGuide />}
			{isLinkToValidArticle && <ArticleRevisionTrigger itemLink={itemLink} />}
			<ShowInExplorer item={itemLink} />
			{(isLinkToValidArticle || canMove || isTauri) && <DropdownMenuSeparator />}
			<BugsnagTrigger itemLogicPath={itemLink.ref.path} />
			{!isReadOnlyItem && (
				<>
					<DropdownMenuSeparator />
					<DeleteItemTrigger itemLink={itemLink} />
				</>
			)}
		</>
	);
};
