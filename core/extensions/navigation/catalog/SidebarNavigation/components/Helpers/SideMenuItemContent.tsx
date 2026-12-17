import Link from "@components/Atoms/Link";
import Url from "@core-ui/ApiServices/Types/Url";
import { cn } from "@core-ui/utils/cn";
import type { DraggableAttributes, DraggableSyntheticListeners } from "@dnd-kit/core";
import t from "@ext/localization/locale/translate";
import { useNavigationItemClick } from "@ext/navigation/catalog/SidebarNavigation/hooks/useNavigationItemClick";
import {
	NAVIGATION_HOVER_ID_ATTR,
	useNavigationTreeStore,
} from "@ext/navigation/catalog/SidebarNavigation/store/navigationTreeStore";
import { getTreeId } from "@ext/navigation/catalog/SidebarNavigation/utils/getTreeId";
import { isGroupNode } from "@ext/navigation/catalog/SidebarNavigation/utils/isGroupNode";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import { SidebarMenuItem, SidebarMenuSubButton, SidebarMenuSubItem } from "@ui-kit/Sidebar";
import { memo, type ReactNode } from "react";
import { NavigationConflictIndicator } from "./NavigationConflictIndicator";
import { NavigationIndicator } from "./NavigationIndicator";
import { NavigationItemCommentCounter } from "./NavigationItemCommentCounter";
import { NavigationItemLink } from "./NavigationItemLink";
import { NavigationTitleTooltip } from "./NavigationTitleTooltip";
import { NavigationTreeItemActions } from "./NavigationTreeItemActions";
import { SidebarMenuButton } from "./SidebarMenuButton";

export interface SideMenuItemContentProps {
	isNested: boolean;
	isCategory: boolean;
	level: number;
	data: ItemLink;
	isSelected: boolean;
	isMultiSelected: boolean;
	onSelect: () => void;
	trigger?: ReactNode;
	isDragging?: boolean;
	/** The parent a hovered insertion line adds an article to. */
	isInsertionTarget?: boolean;
	/** A drop released now lands inside this row. */
	isDropTarget?: boolean;
	onAddChild?: () => void;
	draggableRef?: (el: HTMLElement | null) => void;
	dragListeners?: DraggableSyntheticListeners;
	dragAttributes?: DraggableAttributes;
}

interface SideMenuItemBodyProps {
	data: ItemLink;
	trigger?: ReactNode;
	onAddChild?: () => void;
}

const SideMenuItemBody = ({ data, trigger, onAddChild }: SideMenuItemBodyProps) => (
	<>
		<span className={cn("flex min-w-0 items-center", trigger ? "gap-1.5" : "gap-2")}>
			{data.ref.path && <NavigationConflictIndicator path={data.ref.path} />}
			<NavigationTitleTooltip>{data.title || data.external || <>&nbsp;</>}</NavigationTitleTooltip>
			<NavigationItemCommentCounter pathname={data.pathname} />
		</span>
		{trigger && <span className="text-fade-none order-2 -ml-0.5 flex shrink-0">{trigger}</span>}
		<NavigationTreeItemActions
			actsOnSelection
			itemLink={data}
			keepChevronInPlace={Boolean(trigger)}
			onAddChild={onAddChild}
		/>
	</>
);

const SideMenuItemContentInner = (props: SideMenuItemContentProps) => {
	const {
		isNested,
		isCategory,
		level,
		data,
		isSelected,
		isMultiSelected,
		onSelect,
		trigger,
		isDragging,
		isInsertionTarget,
		isDropTarget,
		onAddChild,
		draggableRef,
		dragListeners,
		dragAttributes,
	} = props;
	const isGroup = isGroupNode(data);
	const isFilteredOut = useNavigationTreeStore((state) => state.filteredOutIds.has(data.ref.path));
	const ItemWrapper = isNested ? SidebarMenuSubItem : SidebarMenuItem;
	const ButtonComponent = isNested ? SidebarMenuSubButton : SidebarMenuButton;
	const isLinkInsideButton = isNested && !isSelected && !isGroup;

	const { onClick, onClickCapture } = useNavigationItemClick({
		id: getTreeId(data),
		itemPath: data.pathname,
		isSelected,
		isGroup,
		onSelect,
	});

	const body = <SideMenuItemBody data={data} onAddChild={onAddChild} trigger={trigger} />;

	return (
		<NavigationItemLink data={data} disabled={isSelected || isNested || isGroup}>
			<ItemWrapper
				className={cn(
					"relative select-none hover:cursor-pointer",
					isDragging && "opacity-50",
					isFilteredOut && "opacity-50",
				)}
				data-qa={`catalog-navigation-${isCategory ? "category" : "article"}-link-level-${level}`}
				ref={draggableRef}
			>
				{data.ref.path && <NavigationIndicator level={level} path={data.ref.path} />}
				<ButtonComponent
					{...{ [NAVIGATION_HOVER_ID_ATTR]: getTreeId(data) }}
					aria-label={data.title || data.external}
					className={cn(
						"group/nav h-7 rounded-lg py-1.5 pr-1.5 font-light data-[active=true]:font-normal text-primary-fg",
						"data-[active=true]:hover:bg-primary-bg-hover data-[active=true]:hover:text-primary-accent select-none",
						(isInsertionTarget || isDropTarget) && "bg-secondary-bg-hover",
						data.external && "text-secondary-fg/60",
					)}
					data-drop-target={isDropTarget || undefined}
					isActive={isSelected || isMultiSelected}
					onClick={onClick}
					onClickCapture={onClickCapture}
					title={isFilteredOut ? t("catalog.views.filtered-out") : undefined}
					{...dragListeners}
					{...dragAttributes}
					{...(isLinkInsideButton ? { asChild: true } : { type: "button" })}
				>
					{isLinkInsideButton ? <Link href={Url.from(data)}>{body}</Link> : body}
				</ButtonComponent>
			</ItemWrapper>
		</NavigationItemLink>
	);
};

export const SideMenuItemContent = memo(SideMenuItemContentInner);
