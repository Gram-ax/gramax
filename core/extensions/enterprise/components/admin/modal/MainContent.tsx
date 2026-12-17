import { cn } from "@core-ui/utils/cn";
import { AdminHeaderProvider } from "@ext/enterprise/components/admin/contexts/AdminHeaderContext";
import type { PluginDetailParams } from "@ext/enterprise/components/admin/contexts/AdminNavigationContext";
import { type AdminNavigateFunction, useAdminPage } from "@ext/enterprise/components/admin/hooks/useAdminPage";
import { AdminFooterOutlet, AdminHeaderOutlet } from "@ext/enterprise/components/admin/modal/AdminHeaderOutlet";
import { AdminPageContent } from "@ext/enterprise/components/admin/modal/AdminPageContent";
import { useAdminSettingsSearch } from "@ext/enterprise/components/admin/search/useAdminSettingsSearch";
import { AdminPageSidebarItem } from "@ext/enterprise/components/admin/sidebar/AdminPageSidebarItem";
import { getSidebarPlugins, PluginsSidebarItems } from "@ext/enterprise/components/admin/sidebar/PluginsSidebarItems";
import type { GesErrorCode } from "@ext/enterprise/errors/GesError";
import { adminPageDescriptors, sidebarSections } from "@ext/enterprise/model/AdminPageModel";
import type { Settings } from "@ext/enterprise/types/EnterpriseAdmin";
import { Page } from "@ext/enterprise/types/Page";
import type { AdminLink } from "@ext/enterprise/utils/adminLink";
import { getAdminPageDescription, getAdminPageTitle } from "@ext/enterprise/utils/getAdminPageTitle";
import t from "@ext/localization/locale/translate";
import { WithSettingsSearch } from "@ext/settings/components/SettingsSearchSection";
import { useSettingsNavigate } from "@ext/settings/components/shared";
import { IconButton } from "@ui-kit/Button";
import { Icon, type IconCode } from "@ui-kit/Icon";
import { SettingsWindow, WINDOW_DRAG_HANDLE_ATTRIBUTE, WINDOW_DRAG_HANDLE_CLASS } from "@ui-kit/SettingsWindow";
import { SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarMenu } from "@ui-kit/Sidebar";
import { TextLink } from "@ui-kit/TextLink";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { useCallback, useEffect, useState } from "react";

const DEFAULT_LINK: AdminLink = { page: Page.WORKSPACE };

interface MainContentProps {
	link?: AdminLink;
	open: boolean;
	onDialogOpenChange: (next: boolean) => void;
	onClose: () => void;
}

export const MainContent = ({ link, open, onDialogOpenChange, onClose }: MainContentProps) => {
	const { settings, globalError, retry, page, pageParams, tryNavigate } = useAdminPage();
	const [isReportOpen, setIsReportOpen] = useState(false);
	const [query, setQuery] = useState("");
	const search = useAdminSettingsSearch({
		query,
		onQueryChange: setQuery,
		tryNavigate,
		availability: {
			suggestionsEnabled: settings?.search?.suggestions?.enabled ?? true,
			guestsEnabled: settings?.workspace?.modules?.guests ?? false,
			lfsAuto: settings?.workspace?.git?.lfs?.auto ?? false,
			feedbackEnabled: settings?.feedback?.enabled ?? false,
			ratingScale: settings?.feedback?.rating.kind === "scale",
		},
	});

	// biome-ignore lint/correctness/useExhaustiveDependencies: one time setup
	useEffect(() => {
		const target = link ?? DEFAULT_LINK;
		void tryNavigate(target.page, target.params);
	}, []);

	return (
		<SettingsWindow
			expanded={isReportOpen}
			mainContent={
				<WithSettingsSearch search={isReportOpen ? { ...search, isSearching: false } : search}>
					<MainContentBody
						expanded={isReportOpen}
						globalError={globalError}
						onExpand={() => setIsReportOpen(true)}
						onRestore={() => setIsReportOpen(false)}
						onRetry={retry}
						page={page}
					/>
				</WithSettingsSearch>
			}
			onClose={onClose}
			onDialogOpenChange={(next) => {
				if (!next && isReportOpen) setIsReportOpen(false);
				else onDialogOpenChange(next);
			}}
			open={open}
			search={search}
			sidebarTabs={
				<AdminSidebarSections
					onQueryChange={setQuery}
					page={page}
					pageParams={pageParams as PluginDetailParams}
					settings={settings}
					tryNavigate={tryNavigate}
				/>
			}
			size="large"
			startOnPage={!!link}
			title={isReportOpen ? getAdminPageTitle(page) : t("enterprise.admin.settings-title")}
		/>
	);
};

interface AdminSidebarSectionsProps {
	page: Page;
	pageParams: PluginDetailParams;
	settings: Readonly<Partial<Settings>>;
	tryNavigate: AdminNavigateFunction;
	onQueryChange: (query: string) => void;
}

const AdminSidebarSections = ({
	page,
	pageParams,
	settings,
	tryNavigate,
	onQueryChange,
}: AdminSidebarSectionsProps) => {
	const onNavigated = useSettingsNavigate();
	const navigateFromSidebar = useCallback<AdminNavigateFunction>(
		async (nextPage, params) => {
			onQueryChange("");
			await tryNavigate(nextPage, params, onNavigated);
		},
		[onQueryChange, tryNavigate, onNavigated],
	);
	const activePage = page;

	return (
		<>
			{sidebarSections.map((section) => {
				const pluginPages = section.kind === "plugin-pages" ? getSidebarPlugins(settings) : [];
				if (section.kind === "plugin-pages" && !pluginPages.length) return null;

				return (
					<SidebarGroup className="p-0" key={section.label ?? "main"}>
						{section.label && <SidebarGroupLabel>{t(section.label)}</SidebarGroupLabel>}
						<SidebarGroupContent>
							<SidebarMenu className="gap-0.5">
								{section.kind === "plugin-pages" ? (
									<PluginsSidebarItems
										activePage={activePage}
										pageParams={pageParams}
										plugins={pluginPages}
										tryNavigate={navigateFromSidebar}
									/>
								) : (
									section.items.map((model) => (
										<AdminPageSidebarItem
											activePage={activePage}
											key={model.page}
											model={model}
											tryNavigate={navigateFromSidebar}
										/>
									))
								)}
							</SidebarMenu>
						</SidebarGroupContent>
					</SidebarGroup>
				);
			})}
		</>
	);
};

interface MainContentBodyProps {
	page: Page;
	expanded: boolean;
	globalError: GesErrorCode | null;
	onExpand: () => void;
	onRestore: () => void;
	onRetry: () => void;
}

const MainContentBody = (props: MainContentBodyProps) => {
	const { page, expanded, globalError, onExpand, onRestore, onRetry } = props;
	const { expandable, docsUrl } = adminPageDescriptors[page] ?? {};

	return (
		<div className="flex min-h-0 w-full max-w-full flex-1 flex-col [--table-bleed:1.25rem]">
			<AdminHeaderProvider>
				<div
					{...{ [WINDOW_DRAG_HANDLE_ATTRIBUTE]: true }}
					className={cn(
						"shrink-0 pl-5 pt-3",
						expanded ? "pb-0 pr-3.5" : "pb-3 pr-12",
						!expanded && WINDOW_DRAG_HANDLE_CLASS,
					)}
				>
					<AdminHeaderOutlet
						description={
							expanded ? undefined : (
								<>
									{getAdminPageDescription(page)}
									{docsUrl && (
										<>
											{" "}
											<TextLink href={t(docsUrl)} rel="noopener noreferrer" target="_blank">
												{t("more")}
											</TextLink>
										</>
									)}
								</>
							)
						}
						extraActions={
							expandable && (
								<ReportSizeButton
									icon={expanded ? "minimize-2" : "maximize-2"}
									label={t(expanded ? "floating-panel.restore" : "floating-panel.maximize")}
									onClick={expanded ? onRestore : onExpand}
								/>
							)
						}
						titlePrefix={
							expanded ? (
								<Icon
									className="size-[1.125rem] shrink-0"
									icon={adminPageDescriptors[page].icon as IconCode}
								/>
							) : undefined
						}
					/>
				</div>
				<AdminPageContent globalError={globalError} onRetry={onRetry} page={page} />
				<AdminFooterOutlet />
			</AdminHeaderProvider>
		</div>
	);
};

const ReportSizeButton = ({ icon, label, onClick }: { icon: IconCode; label: string; onClick: () => void }) => (
	<Tooltip>
		<TooltipTrigger asChild>
			<IconButton aria-label={label} icon={icon} onClick={onClick} variant="outline" />
		</TooltipTrigger>
		<TooltipContent>{label}</TooltipContent>
	</Tooltip>
);
