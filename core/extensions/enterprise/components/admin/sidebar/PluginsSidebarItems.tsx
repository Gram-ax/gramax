import type { PluginDetailParams } from "@ext/enterprise/components/admin/contexts/AdminNavigationContext";
import type { AdminNavigateFunction } from "@ext/enterprise/components/admin/hooks/useAdminPage";
import { SidePluginIcon } from "@ext/enterprise/components/admin/settings/plugins/plugin.common";
import type { Settings } from "@ext/enterprise/types/EnterpriseAdmin";
import { Page } from "@ext/enterprise/types/Page";
import { Icon } from "@ui-kit/Icon";
import { SidebarMenuButton, SidebarMenuItem } from "@ui-kit/Sidebar";

export interface PluginsSidebarItemsProps {
	plugins: ReturnType<typeof getSidebarPlugins>;
	pageParams: PluginDetailParams;
	activePage: Page;
	tryNavigate: AdminNavigateFunction;
}

export const getSidebarPlugins = (settings: Readonly<Partial<Settings>>) =>
	(settings?.plugins?.plugins ?? []).filter((plugin) => !(plugin.metadata.isBuiltIn && !plugin.metadata.navigateTo));

export const PluginsSidebarItems = ({ plugins, activePage, pageParams, tryNavigate }: PluginsSidebarItemsProps) => {
	return (
		<>
			{plugins.map((plugin) => {
				const { id, isBuiltIn, navigateTo, icon, disabled, name } = plugin.metadata;
				const isActive = isBuiltIn
					? activePage === navigateTo
					: activePage === Page.PLUGIN_DETAIL && pageParams?.selectedPluginId === id;

				return (
					<SidebarMenuItem key={id}>
						<SidebarMenuButton
							className="hover:[&>svg]:text-primary-fg"
							isActive={isActive}
							onClick={() =>
								isBuiltIn && navigateTo
									? void tryNavigate(navigateTo as Page)
									: void tryNavigate(Page.PLUGIN_DETAIL, { selectedPluginId: id })
							}
						>
							{icon ? <Icon icon={icon} /> : <SidePluginIcon disabled={disabled} />}
							<span>{name}</span>
						</SidebarMenuButton>
					</SidebarMenuItem>
				);
			})}
		</>
	);
};
