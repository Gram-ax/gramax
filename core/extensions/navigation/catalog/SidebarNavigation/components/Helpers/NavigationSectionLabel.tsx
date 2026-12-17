import type { IconCode } from "@components/Atoms/Icon/LucideIcon";
import { useRouter } from "@core/Api/useRouter";
import { NAVIGATION_HOVER_ID_ATTR } from "@ext/navigation/catalog/SidebarNavigation/store/navigationTreeStore";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import { Icon } from "@ui-kit/Icon";
import { SidebarGroupLabel } from "@ui-kit/Sidebar";
import { useCallback } from "react";
import { NavigationItemCommentCounter } from "./NavigationItemCommentCounter";
import { NavigationTitleTooltip } from "./NavigationTitleTooltip";
import { NavigationTreeItemActions } from "./NavigationTreeItemActions";

interface NavigationSectionLabelProps {
	data: ItemLink;
	icon?: IconCode;
}

export const NavigationSectionLabel = ({ data, icon = "layers-3" }: NavigationSectionLabelProps) => {
	const router = useRouter();

	const handleClick = useCallback(() => {
		if (data.pathname) void router.pushPath(data.pathname, undefined, { keepSticky: true });
	}, [data?.pathname, router]);

	return (
		<SidebarGroupLabel
			{...{ [NAVIGATION_HOVER_ID_ATTR]: data.ref.path }}
			className="group/nav mb-0.5 h-8 select-none cursor-pointer gap-2 p-2 pr-1.5 text-muted hover:bg-secondary-bg-hover hover:text-secondary-fg"
			onClick={handleClick}
		>
			<Icon icon={icon} />
			<NavigationTitleTooltip className="text-xs font-medium">{data.title}</NavigationTitleTooltip>
			<NavigationItemCommentCounter pathname={data.pathname} />
			<NavigationTreeItemActions itemLink={data} />
		</SidebarGroupLabel>
	);
};
