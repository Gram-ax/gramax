import { useCopyFeedback } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/hooks/useCopyFeedback";
import type { ShareLevel } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/sharePopoverPreferences";
import type { ShareTarget } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/sharePopoverStore";
import { DocportalHomeLogo } from "@components/Pages/components/DocportalHomeLogo";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { useShareUrl } from "@core-ui/hooks/useShareUrl";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import t from "@ext/localization/locale/translate";
import getStorageNameByData from "@ext/storage/logic/utils/getStorageNameByData";
import useStorage from "@ext/storage/logic/utils/useStorage";
import { Badge } from "@ui-kit/Badge";
import { Button } from "@ui-kit/Button";
import { Icon } from "@ui-kit/Icon";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import { HomeLogo } from "../../../../../../../apps/web/src/components/Atoms/HomeLogo";

export const getArticleShareHintKey = ({
	canEditAccess,
	isOpenSource,
}: {
	canEditAccess: boolean;
	isOpenSource: boolean;
}) => {
	if (isOpenSource) return "catalog.share.share-toggle.article-link.git-hint";
	return canEditAccess
		? "catalog.share.share-toggle.article-link.owner-hint"
		: "catalog.share.share-toggle.article-link.reader-hint";
};

export const ShareLink = ({
	canEditAccess,
	isOpenSource,
	level,
	target,
}: {
	canEditAccess: boolean;
	isOpenSource: boolean;
	level: ShareLevel;
	target: Pick<ShareTarget, "pathname" | "title">;
}) => {
	const page = PageDataContextService.value;
	const catalog = useCatalogPropsStore((state) => state.data);
	const storage = useStorage();
	const { isDocportal, isStatic } = usePlatform();
	const shareUrl = useShareUrl(level === "article" ? target.pathname : (catalog?.link?.pathname ?? ""));
	const hintKey = getArticleShareHintKey({ canEditAccess, isOpenSource });
	const storageDomain = storage
		? getStorageNameByData(storage as GitSourceData)
		: page.domain.replace(/^https?:\/\//, "");
	const title = level === "article" ? target.title || t("catalog.share.share-toggle.article") : catalog?.title;
	const subtitle =
		level === "article"
			? t("catalog.share.share-toggle.article-link.subtitle")
			: t("catalog.share.share-toggle.catalog-link.subtitle");
	const cardCopy = useCopyFeedback(shareUrl);
	const buttonCopy = useCopyFeedback(shareUrl);

	return (
		<div className="space-y-3">
			<button
				className="group relative w-full overflow-hidden rounded-xl border border-secondary-border bg-secondary-bg text-left hover:bg-secondary-bg-hover"
				onClick={() => void cardCopy.onCopy()}
				type="button"
			>
				<div className="flex h-32 items-center justify-center bg-secondary-bg p-6">
					{isDocportal ? <DocportalHomeLogo /> : <HomeLogo />}
				</div>
				<div className="space-y-0.5 bg-primary-bg p-3 group-hover:bg-primary-bg">
					<TextOverflowTooltip className="block text-[11px] text-muted-foreground" triggerTag="p">
						{shareUrl}
					</TextOverflowTooltip>
					<TextOverflowTooltip className="block text-sm font-medium" triggerTag="p">
						{title}
					</TextOverflowTooltip>
					<p className="text-xs text-muted-foreground">{subtitle}</p>
				</div>
				{cardCopy.isCopied && (
					<span className="absolute inset-0 flex items-center justify-center bg-black/30" role="status">
						<Badge focus="low" size="sm">
							<Icon className="size-4" icon="check" />
							{t("catalog.share.share-toggle.article-link.copied")}
						</Badge>
					</span>
				)}
			</button>
			<Button
				aria-label={buttonCopy.isCopied ? t("catalog.share.share-toggle.article-link.copied") : undefined}
				className="w-full"
				onClick={() => void buttonCopy.onCopy()}
				startIcon={buttonCopy.isCopied ? "check" : "link"}
				variant="primary"
			>
				{t("catalog.share.share-toggle.article-link.copy")}
			</Button>
			{!isStatic && (
				<div className="flex gap-1.5 items-center text-xs text-muted-foreground">
					{!isOpenSource && canEditAccess && <Icon className="mt-0.5 size-3 shrink-0" icon="lock" />}
					<p
						dangerouslySetInnerHTML={{
							// biome-ignore lint/style/useNamingConvention: __html is React's own key for dangerouslySetInnerHTML
							__html: t(hintKey, { domain: storageDomain }),
						}}
					/>
				</div>
			)}
		</div>
	);
};
