import { useIsDownloadAllowed } from "@components/Actions/useIsDownloadAllowed";
import type {
	ShareLevel,
	SharePopoverPreferences,
} from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/sharePopoverPreferences";
import {
	type ShareTarget,
	useSharePopoverStore,
} from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/sharePopoverStore";
import { useRouter } from "@core/Api/useRouter";
import GitIndexService from "@core-ui/ContextServices/GitIndexService";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { useArticlePropsStore } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import { useGesCloudOrganizationStore } from "@ext/enterprise-cloud/ui-logic/stores/GesCloudOrganizationStore/GesCloudOrganizationStore.provider";
import useIsOffline from "@ext/errorHandlers/hooks/useIsOffline";
import { usePublishPanel } from "@ext/git/core/GitPublish/PublishPanel/usePublishPanel";
import t from "@ext/localization/locale/translate";
import { Alert, AlertButton, AlertDescription, AlertIcon } from "@ui-kit/Alert";
import { Button } from "@ui-kit/Button";
import { ToggleGroup, ToggleGroupItem } from "@ui-kit/ToggleGroup";
import { CatalogAccessSettings, type CatalogAccessSettingsProps } from "./CatalogAccessSettings";
import { ExportPopoverContent } from "./ExportPopoverContent";
import { LevelTabs } from "./LevelTabs";
import { OfflineTooltip } from "./OfflineTooltip";
import { ShareLink } from "./ShareLink";
import { StaticSiteCopyLink } from "./StaticSiteCopyLink";
import { UnpublishedShare } from "./UnpublishedShare";
import { WebPublishContent } from "./WebPublishContent";

type ShareTab = SharePopoverPreferences["tab"];

const shareTabs = [
	{ tab: "share", label: "catalog.share.name" },
	{ tab: "export", label: "catalog.share.export" },
] as const;
const webPublishTab = { tab: "web", label: "catalog.share.web-publish.name" } as const;

/** A portal catalog with downloads off has nothing to export: the popover is sharing only. */
export const shareTabsFor = (canDownload: boolean) =>
	canDownload ? shareTabs : shareTabs.filter(({ tab }) => tab !== "export");

/** The saved level, or the catalog outside an article; the saved choice stays for the next article. */
export const shareLevelFor = ({
	isArticle,
	preferences,
}: {
	isArticle: boolean;
	preferences: SharePopoverPreferences;
}): ShareLevel => (preferences.shareLevel === "article" && isArticle ? "article" : "catalog");

export const getShareDescriptionKey = ({
	canEditAccess,
	isOpenSource,
	level,
}: {
	canEditAccess: boolean;
	isOpenSource: boolean;
	level: ShareLevel;
}) => {
	if (!canEditAccess)
		return isOpenSource
			? "catalog.share.share-toggle.description.reader-git"
			: "catalog.share.share-toggle.description.reader";
	if (isOpenSource) return "catalog.share.share-toggle.description.owner-git";
	return level === "catalog"
		? "catalog.share.share-toggle.description.catalog-access"
		: "catalog.share.share-toggle.description.article-access";
};

export interface SharePopoverContentProps extends CatalogAccessSettingsProps {
	accessError: boolean;
	canLoadAccess: boolean;
	preferences: SharePopoverPreferences;
	onPreferencesChange: (preferences: Partial<SharePopoverPreferences>) => void;
	isOpenSource: boolean;
	isUnpublished: boolean;
	/** Absent while the catalog cannot be published from here. */
	onPublishCatalog?: () => void;
}

export const SharePopoverContent = ({
	accessError,
	canLoadAccess,
	preferences,
	onPreferencesChange,
	isOpenSource,
	isUnpublished,
	onPublishCatalog,
	...accessSettings
}: SharePopoverContentProps) => {
	const { canEditAccess, membersError, onReloadAccess } = accessSettings;
	const menuTarget = useSharePopoverStore((state) => state.target);
	const articlePath = useArticlePropsStore((state) => state?.data?.ref.path);
	const articleTitle = useArticlePropsStore((state) => state?.data?.title);
	const routerPath = useRouter().path;
	const target: ShareTarget = menuTarget
		? { isArticle: true, refPath: menuTarget.ref.path, pathname: menuTarget.pathname, title: menuTarget.title }
		: {
				isArticle: PageDataContextService.value.isArticle,
				refPath: articlePath,
				pathname: routerPath,
				title: articleTitle,
			};
	const { isArticle } = target;
	const overview = GitIndexService.getOverview();
	const hasUnpublishedChanges = overview.added + overview.deleted + overview.modified > 0;
	const { toggle: togglePublishPanel } = usePublishPanel();
	const isOffline = useIsOffline();
	const canEditOrganization = useGesCloudOrganizationStore((state) =>
		state.organizations.some(
			(item) => item.type === "organization" && item.organizationInfo.current && item.organizationInfo.canEdit,
		),
	);
	const canPublishToWeb = accessSettings.isCloud && !isUnpublished && canEditOrganization;
	const baseTabs = shareTabsFor(useIsDownloadAllowed());
	const tabs = canPublishToWeb ? [...baseTabs, webPublishTab] : baseTabs;
	const tab = tabs.some((shown) => shown.tab === preferences.tab) ? preferences.tab : "share";
	const level = shareLevelFor({ isArticle, preferences });
	const descriptionKey = getShareDescriptionKey({ canEditAccess, isOpenSource, level });

	return (
		<>
			<ToggleGroup
				aria-label={t("catalog.share.name")}
				className="flex w-full justify-start border-b border-secondary-border"
				onValueChange={(value: ShareTab | "") => {
					if (value) onPreferencesChange({ tab: value });
				}}
				type="single"
				value={tab}
			>
				{tabs.map(({ tab, label }) => (
					<ToggleGroupItem
						className="flex-1 rounded-none rounded-t-lg border-b-2 px-0 border-transparent hover:!bg-transparent data-[state=on]:bg-transparent data-[state=on]:border-primary-fg"
						key={tab}
						value={tab}
					>
						{t(label)}
					</ToggleGroupItem>
				))}
			</ToggleGroup>

			<div className="space-y-3 px-2 py-3" hidden={tab !== "share"}>
				{isUnpublished ? (
					<UnpublishedShare isOpenSource={isOpenSource} onPublish={onPublishCatalog} />
				) : (
					<>
						<p className="text-xs text-muted-foreground">{t(descriptionKey)}</p>
						{hasUnpublishedChanges && (
							<Alert focus="high" status="warning">
								<AlertIcon icon="alert-triangle" />
								<AlertDescription className="text-xs">
									{t("catalog.share.unpublished-changes.description")}
								</AlertDescription>
								<OfflineTooltip disabled={isOffline}>
									<AlertButton disabled={isOffline} onClick={() => togglePublishPanel()}>
										{t("catalog.share.unpublished-changes.publish")}
									</AlertButton>
								</OfflineTooltip>
							</Alert>
						)}
						<LevelTabs<ShareLevel>
							ariaLabel={t("catalog.share.share-level")}
							levels={[{ level: "catalog" }, { level: "article", disabled: !isArticle }]}
							onChange={(shareLevel) => onPreferencesChange({ shareLevel })}
							value={level}
						/>
						{canLoadAccess && (
							<div hidden={level !== "catalog"}>
								<CatalogAccessSettings {...accessSettings} />
							</div>
						)}
						{(level === "article" || !canLoadAccess) && (
							<ShareLink
								canEditAccess={canEditAccess}
								isOpenSource={isOpenSource}
								key={level}
								level={level}
								target={target}
							/>
						)}
						<StaticSiteCopyLink />
					</>
				)}
				{!isUnpublished && !isOpenSource && (accessError || membersError) && (
					<div className="space-y-2 text-sm" role="alert">
						{accessError && <p>{t("catalog.share.access-error")}</p>}
						{membersError && <p>{t("catalog.share.members-error")}</p>}
						<Button onClick={() => void onReloadAccess()} variant="outline">
							{t("catalog.share.retry-load")}
						</Button>
					</div>
				)}
			</div>
			{tab === "export" && (
				<ExportPopoverContent
					itemRefPath={target.refPath}
					onPreferencesChange={onPreferencesChange}
					preferences={preferences}
				/>
			)}
			{tab === "web" && (
				<WebPublishContent
					itemRefPath={target.refPath}
					onPreferencesChange={onPreferencesChange}
					preferences={preferences}
				/>
			)}
		</>
	);
};
