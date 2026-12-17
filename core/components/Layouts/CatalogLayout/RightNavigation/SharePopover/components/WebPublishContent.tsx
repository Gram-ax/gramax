import { useItemLinks } from "@core-ui/stores/ItemLinksStore/ItemLinksStore.provider";
import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import { Icon } from "@ui-kit/Icon";
import { Loader } from "@ui-kit/Loader";
import { useMemo } from "react";
import { useCatalogResource } from "../hooks/useCatalogResource";
import { type StaticSitesLoad, useStaticSites } from "../hooks/useStaticSites";
import { getExportItemFromLinks } from "../model/exportChoice";
import type { SharePopoverPreferences } from "../model/sharePopoverPreferences";
import { webPublishTargetsFor } from "../model/webPublishScope";
import { webPublishViewOf } from "../model/webPublishView";
import { LevelTabs } from "./LevelTabs";
import { OtherStaticSites } from "./OtherStaticSites";
import { WebPublishCard } from "./WebPublishCard";

interface WebPublishContentProps {
	/** The article or section to host besides the catalog. */
	itemRefPath?: string;
	preferences: SharePopoverPreferences;
	onPreferencesChange: (preferences: Partial<SharePopoverPreferences>) => void;
}

export const WebPublishContent = (props: WebPublishContentProps) => {
	const { catalog, resourceId } = useCatalogResource();
	if (!resourceId || !catalog) return null;

	return (
		<div className="space-y-3 px-2 py-3">
			<p className="text-[13px] text-muted-foreground">{t("catalog.share.web-publish.description")}</p>
			{/* A new catalog starts from its own sites and branch, not the previous one's. */}
			<WebPublishSites catalog={catalog} key={resourceId} resourceId={resourceId} {...props} />
		</div>
	);
};

interface WebPublishSitesProps extends WebPublishContentProps {
	resourceId: string;
	catalog: { name: string; title: string };
}

const isHosted = (load: StaticSitesLoad, scopePath: string) =>
	load.status === "loaded" &&
	load.sites.some((site) => site.scopePath === scopePath && webPublishViewOf(site).status === "published");

const HostedLevelMark = () => (
	<Icon
		aria-label={t("catalog.share.web-publish.status.published")}
		className="size-3.5 text-status-success"
		icon="globe"
	/>
);

const WebPublishSites = ({
	resourceId,
	catalog,
	itemRefPath,
	preferences,
	onPreferencesChange,
}: WebPublishSitesProps) => {
	const { load, isRequesting, publish, unpublish, cancelBuild, setSearchIndexing, reload } =
		useStaticSites(resourceId);
	const itemLinks = useItemLinks();
	const targets = useMemo(
		() => webPublishTargetsFor({ links: itemLinks, catalog, ...getExportItemFromLinks(itemLinks, itemRefPath) }),
		[catalog, itemLinks, itemRefPath],
	);
	// A saved level the open page cannot take stays saved: it comes back on a page that can.
	const target = targets.find(({ level }) => level === preferences.webPublishLevel) ?? targets[0];

	return (
		<>
			<LevelTabs
				ariaLabel={t("catalog.share.web-publish.level")}
				levels={targets.map(({ level, scopePath }) => ({
					level,
					icon: isHosted(load, scopePath) && <HostedLevelMark />,
				}))}
				onChange={(webPublishLevel) => onPreferencesChange({ webPublishLevel })}
				value={target.level}
			/>
			{load.status === "loading" && (
				<div className="flex justify-center py-6">
					<Loader />
				</div>
			)}
			{load.status === "error" && (
				<div className="space-y-2 text-sm" role="alert">
					<p>{t("catalog.share.web-publish.load-error")}</p>
					<Button onClick={() => void reload()} variant="outline">
						{t("catalog.share.retry-load")}
					</Button>
				</div>
			)}
			{load.status === "loaded" && (
				<div className="space-y-3 rounded-xl border border-secondary-border p-3">
					<WebPublishCard
						isRequesting={isRequesting}
						key={target.scopePath}
						onCancelBuild={() => void cancelBuild(target.scopePath)}
						onPublish={(branch, searchIndexing) => void publish(target.scopePath, branch, searchIndexing)}
						onSearchIndexingChange={(searchIndexing) =>
							void setSearchIndexing(target.scopePath, searchIndexing)
						}
						onUnpublish={() => void unpublish(target.scopePath)}
						resourceId={resourceId}
						site={load.sites.find((site) => site.scopePath === target.scopePath) ?? null}
						target={target}
					/>
					<OtherStaticSites
						catalog={catalog}
						disabled={isRequesting}
						onSearchIndexingChange={(scopePath, searchIndexing) =>
							void setSearchIndexing(scopePath, searchIndexing)
						}
						onUnpublish={(scopePath) => void unpublish(scopePath)}
						resourceId={resourceId}
						sites={load.sites.filter((site) => site.scopePath !== target.scopePath)}
					/>
				</div>
			)}
		</>
	);
};
