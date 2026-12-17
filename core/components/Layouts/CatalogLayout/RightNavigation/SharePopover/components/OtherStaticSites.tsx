import CollapsibleTitlePath from "@components/Breadcrumbs/CollapsibleTitlePath";
import { useItemLinks } from "@core-ui/stores/ItemLinksStore/ItemLinksStore.provider";
import { cn } from "@core-ui/utils/cn";
import openNewTab from "@core-ui/utils/openNewTab";
import type { StaticSiteState } from "@ext/enterprise-cloud/GesCloudApi";
import t from "@ext/localization/locale/translate";
import { IconButton } from "@ui-kit/Button";
import { ConfirmMenuItem } from "@ui-kit/ConfirmPopover";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTriggerButton,
} from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";
import { ListCounter } from "@ui-kit/ListCounter";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { useCopyFeedback } from "../hooks/useCopyFeedback";
import { levelOfScope, scopeTitlePathOf } from "../model/webPublishScope";
import { otherSiteNoteOf, webPublishViewOf } from "../model/webPublishView";
import { StaticSiteHistorySubMenu } from "./StaticSiteHistory";
import { unpublishConfirmOf } from "./UnpublishStaticSiteButton";

interface OtherStaticSitesProps {
	resourceId: string;
	catalog: { name: string; title: string };
	sites: StaticSiteState[];
	disabled: boolean;
	onUnpublish: (scopePath: string) => void;
	onSearchIndexingChange: (scopePath: string, searchIndexing: boolean) => void;
}

/** The catalog's sites other than the one the card shows. */
export const OtherStaticSites = ({
	resourceId,
	catalog,
	sites,
	disabled,
	onUnpublish,
	onSearchIndexingChange,
}: OtherStaticSitesProps) => {
	const itemLinks = useItemLinks();
	if (!sites.length) return null;

	return (
		<section className="space-y-2 border-t border-secondary-border pt-3">
			<h3 className="flex items-center gap-1.5 text-sm font-medium">
				{t("catalog.share.web-publish.others")}
				<ListCounter className="ml-0" count={sites.length} />
			</h3>
			<div className="space-y-2">
				{sites.map((site) => (
					<OtherStaticSiteRow
						disabled={disabled}
						key={site.scopePath}
						onSearchIndexingChange={(searchIndexing) =>
							onSearchIndexingChange(site.scopePath, searchIndexing)
						}
						onUnpublish={() => onUnpublish(site.scopePath)}
						resourceId={resourceId}
						site={site}
						titlePath={scopeTitlePathOf(itemLinks, catalog, site.scopePath)}
					/>
				))}
			</div>
		</section>
	);
};

interface OtherStaticSiteRowProps {
	resourceId: string;
	site: StaticSiteState;
	titlePath: string[];
	disabled: boolean;
	onUnpublish: () => void;
	onSearchIndexingChange: (searchIndexing: boolean) => void;
}

const OtherStaticSiteRow = ({
	resourceId,
	site,
	titlePath,
	disabled,
	onUnpublish,
	onSearchIndexingChange,
}: OtherStaticSiteRowProps) => {
	const note = otherSiteNoteOf(site);
	const url = webPublishViewOf(site).status === "unpublishing" ? null : site.url;

	return (
		<div className="flex items-center gap-2">
			<div className="min-w-0 flex-1">
				<CollapsibleTitlePath className="text-sm" titles={titlePath} />
				<p className={cn("text-xs text-muted-foreground", note.isFailure && "text-status-error")}>
					{t(note.key)}
				</p>
			</div>
			{url && <CopySiteLinkIconButton url={url} />}
			<OtherStaticSiteMenu
				disabled={disabled || Boolean(site.activeBuild)}
				onSearchIndexingChange={onSearchIndexingChange}
				onUnpublish={onUnpublish}
				resourceId={resourceId}
				scopePath={site.scopePath}
				searchIndexing={site.searchIndexing}
				url={url}
			/>
		</div>
	);
};

const CopySiteLinkIconButton = ({ url }: { url: string }) => {
	const { isCopied, onCopy } = useCopyFeedback(url);

	return (
		<IconButton
			aria-label={t(isCopied ? "catalog.share.web-publish.link-copied" : "catalog.share.web-publish.copy-link")}
			className="shrink-0 text-muted-foreground"
			icon={isCopied ? "check" : "link"}
			onClick={() => void onCopy()}
			size="sm"
			variant="ghost"
		/>
	);
};

interface OtherStaticSiteMenuProps {
	resourceId: string;
	scopePath: string;
	/** `null` while the site has nothing to open. */
	url: string | null;
	searchIndexing: boolean;
	disabled: boolean;
	onUnpublish: () => void;
	onSearchIndexingChange: (searchIndexing: boolean) => void;
}

const OtherStaticSiteMenu = ({
	resourceId,
	scopePath,
	url,
	searchIndexing,
	disabled,
	onUnpublish,
	onSearchIndexingChange,
}: OtherStaticSiteMenuProps) => {
	const level = levelOfScope(scopePath);

	return (
		<DropdownMenu>
			<DropdownMenuTriggerButton
				aria-label={t("catalog.share.web-publish.site-actions")}
				className="aspect-square shrink-0 p-0 text-muted-foreground"
				disabled={disabled}
				size="sm"
				variant="ghost"
			>
				<Icon className="size-4" icon="ellipsis" />
			</DropdownMenuTriggerButton>
			<DropdownMenuContent align="end">
				{url && (
					<DropdownMenuItem onSelect={() => void openNewTab(url)}>
						<Icon icon="external-link" />
						{t(`catalog.share.web-publish.go-to-site.${level}`)}
					</DropdownMenuItem>
				)}
				{searchIndexing ? (
					<DropdownMenuItem onSelect={() => onSearchIndexingChange(false)}>
						<Icon icon="search" />
						{t("catalog.share.web-publish.search-engines-remove")}
					</DropdownMenuItem>
				) : (
					<Tooltip>
						<TooltipTrigger asChild>
							<DropdownMenuItem onSelect={() => onSearchIndexingChange(true)}>
								<Icon icon="search" />
								{t("catalog.share.web-publish.search-engines-add")}
								<Icon className="ml-auto text-muted-foreground" icon="circle-help" />
							</DropdownMenuItem>
						</TooltipTrigger>
						<TooltipContent>{t("catalog.share.web-publish.search-engines-description")}</TooltipContent>
					</Tooltip>
				)}
				<StaticSiteHistorySubMenu resourceId={resourceId} scopePath={scopePath} />
				<DropdownMenuSeparator />
				<ConfirmMenuItem confirm={unpublishConfirmOf(level)} onConfirm={onUnpublish} type="danger">
					<Icon icon="trash" />
					{t("catalog.share.web-publish.unpublish")}
				</ConfirmMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
};
