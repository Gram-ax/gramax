import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import t from "@ext/localization/locale/translate";
import { Icon } from "@ui-kit/Icon";

/** On a GES Cloud site: takes the reader to Gramax to make a private copy of the site. */
export const StaticSiteCopyLink = () => {
	const copyUrl = PageDataContextService.value.conf.staticSiteCopyUrl;
	if (!copyUrl) return null;

	return (
		<a
			className="flex items-center gap-3 rounded-xl border border-secondary-border p-3 text-inherit no-underline transition-colors hover:bg-secondary-bg-hover"
			href={copyUrl}
			rel="noopener noreferrer"
			target="_blank"
		>
			<Icon className="size-5 shrink-0" icon="download" />
			<span className="min-w-0 flex-1">
				<span className="block text-sm font-medium">{t("catalog.share.site-copy.title")}</span>
				<span className="block text-xs text-muted-foreground">{t("catalog.share.site-copy.description")}</span>
			</span>
			<Icon className="size-4 shrink-0 text-muted-foreground" icon="external-link" />
		</a>
	);
};
