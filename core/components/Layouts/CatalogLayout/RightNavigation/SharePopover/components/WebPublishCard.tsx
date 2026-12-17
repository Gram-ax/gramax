import CollapsibleTitlePath from "@components/Breadcrumbs/CollapsibleTitlePath";
import { useCreepingPercent } from "@core-ui/hooks/useCreepingPercent";
import { cn } from "@core-ui/utils/cn";
import type { StaticSiteState } from "@ext/enterprise-cloud/GesCloudApi";
import { useBranches } from "@ext/git/actions/Branch/BranchPanel/logic/useBranches";
import BranchUpdaterService from "@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService";
import t from "@ext/localization/locale/translate";
import { LoadingButtonTemplate } from "@ui-kit/Button";
import { Icon } from "@ui-kit/Icon";
import { IconTooltip } from "@ui-kit/IconTooltip";
import { SwitchField } from "@ui-kit/Switch";
import { useEffect, useState } from "react";
import type { WebPublishTarget } from "../model/webPublishScope";
import { webPublishFailureOf, webPublishViewOf } from "../model/webPublishView";
import { PublishedSiteLink } from "./PublishedSiteLink";
import { ShareProgressButton } from "./ShareProgressButton";
import { StaticSiteBranchSelect } from "./StaticSiteBranchSelect";
import { StaticSiteFailureAlert } from "./StaticSiteFailureAlert";
import { StaticSiteHistoryButton } from "./StaticSiteHistory";
import { UnpublishStaticSiteButton } from "./UnpublishStaticSiteButton";

export const FINISH_SETTLE_MS = 700;

interface WebPublishCardProps {
	resourceId: string;
	target: WebPublishTarget;
	/** `null` while the target has no site. */
	site: StaticSiteState | null;
	isRequesting: boolean;
	onPublish: (branch: string, searchIndexing: boolean) => void;
	onUnpublish: () => void;
	onCancelBuild: () => void;
	onSearchIndexingChange: (searchIndexing: boolean) => void;
}

export const WebPublishCard = ({
	resourceId,
	target,
	site,
	isRequesting,
	onPublish,
	onUnpublish,
	onCancelBuild,
	onSearchIndexingChange,
}: WebPublishCardProps) => {
	const [chosenBranch, setChosenBranch] = useState<string>();
	// Until the target has a site, the choice waits here for the publish request.
	const [chosenSearchIndexing, setChosenSearchIndexing] = useState(false);
	const searchIndexing = site ? site.searchIndexing : chosenSearchIndexing;
	const { branches, isLoading: isBranchesLoading } = useBranches();
	// The site is built from the server's copy of the repository, which has only the pushed branches.
	const pushedBranches = branches.filter((it) => it.remoteName);
	const view = webPublishViewOf(site);
	const failure = webPublishFailureOf(site);
	const [prevStatus, setPrevStatus] = useState(view.status);
	const [isCompleting, setIsCompleting] = useState(false);
	if (view.status !== prevStatus) {
		setPrevStatus(view.status);
		if (prevStatus === "publishing" && view.status === "published" && !failure) setIsCompleting(true);
		else if (isCompleting) setIsCompleting(false);
	}
	// The branches and the current one are unknown until they load, the current one again after a catalog switch.
	const initialBranch = site?.branch ?? BranchUpdaterService.branch?.name;
	const isInitialBranchPushed = pushedBranches.some((it) => it.name === initialBranch);
	const branch =
		view.status === "unpublished" ? (chosenBranch ?? (isInitialBranchPushed ? initialBranch : "")) : site.branch;
	const isBusy = isRequesting || isCompleting || (view.status !== "unpublished" && view.status !== "published");
	const isBuilding = view.status === "publishing" || view.status === "cancelling";
	const isShowingProgress = isBuilding || isCompleting;
	const isPublishedReady = view.status === "published" && !isCompleting;
	const displayStatus = isCompleting ? "publishing" : view.status;
	const buildProgress = useCreepingPercent(
		isCompleting ? 100 : isBuilding ? 10 : 0,
		isCompleting
			? "finish"
			: view.status === "publishing"
				? "creep"
				: view.status === "cancelling"
					? "hold"
					: "exact",
	);

	useEffect(() => {
		if (!isCompleting || buildProgress < 100) return;

		const timer = setTimeout(() => setIsCompleting(false), FINISH_SETTLE_MS);
		return () => clearTimeout(timer);
	}, [isCompleting, buildProgress]);

	const onBranchChange = (next: string) => {
		if (view.status === "published") onPublish(next, searchIndexing);
		else setChosenBranch(next);
	};

	const onSearchIndexingToggle = (next: boolean) => {
		if (site) onSearchIndexingChange(next);
		else setChosenSearchIndexing(next);
	};

	return (
		<div className="space-y-3">
			<div className="flex items-center gap-3">
				<div
					className={cn(
						"flex size-9 shrink-0 items-center justify-center rounded-lg bg-secondary-bg",
						isPublishedReady && "bg-status-success-bg text-status-success",
					)}
				>
					<Icon className="size-4" icon="globe" />
				</div>
				<div className="min-w-0 flex-1">
					<CollapsibleTitlePath className="text-sm font-medium" titles={target.titlePath} />
					<p className={cn("text-xs text-muted-foreground", isPublishedReady && "text-status-success")}>
						{t(`catalog.share.web-publish.status.${displayStatus}`)}
					</p>
				</div>
				{isPublishedReady && (
					<div className="flex shrink-0 items-center gap-0.5">
						<StaticSiteHistoryButton resourceId={resourceId} scopePath={target.scopePath} />
						<UnpublishStaticSiteButton disabled={isBusy} level={target.level} onConfirm={onUnpublish} />
					</div>
				)}
			</div>
			{failure && (
				<StaticSiteFailureAlert
					failure={failure}
					onRetry={failure.retriesSearchIndexing ? () => onSearchIndexingChange(searchIndexing) : undefined}
					retryDisabled={isBusy}
				/>
			)}
			<StaticSiteBranchSelect
				branches={pushedBranches}
				disabled={isBusy}
				isLoading={isBranchesLoading}
				onChange={onBranchChange}
				republishes={isPublishedReady}
				value={branch}
			/>
			{view.status === "published" && !isCompleting && <PublishedSiteLink url={view.url} />}
			<SwitchField
				alignment="right"
				checked={searchIndexing}
				className="justify-between"
				disabled={isRequesting || view.status === "unpublishing"}
				label={
					<span className="flex items-center gap-1.5">
						{t("catalog.share.web-publish.search-engines")}
						<IconTooltip
							className="text-muted-foreground"
							content={t("catalog.share.web-publish.search-engines-description")}
							icon="circle-help"
						/>
					</span>
				}
				onCheckedChange={onSearchIndexingToggle}
			/>
			{(view.status === "unpublished" || isShowingProgress) && (
				<ShareProgressButton
					canCancel={(view.status === "publishing" && !isRequesting) || isCompleting}
					cancelLabel={t("catalog.share.web-publish.cancel")}
					idleDisabled={isBusy || !branch}
					idleIcon="rocket"
					idleLabel={t(`catalog.share.web-publish.publish.${target.level}`)}
					onCancel={() => {
						if (!isCompleting) onCancelBuild();
					}}
					onClick={() => onPublish(branch, searchIndexing)}
					progress={buildProgress}
					progressLabel={t(
						view.status === "cancelling"
							? "catalog.share.web-publish.status.cancelling"
							: "catalog.share.web-publish.status.publishing",
					)}
					testIdPrefix="web-publish"
					view={isShowingProgress ? "progress" : "idle"}
				/>
			)}
			{view.status === "unpublishing" && (
				<LoadingButtonTemplate
					className="w-full"
					text={t("catalog.share.web-publish.status.unpublishing")}
					variant="outline"
				/>
			)}
		</div>
	);
};
