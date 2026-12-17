import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import { useCopyFeedback } from "../hooks/useCopyFeedback";

export const PublishedSiteLink = ({ url }: { url: string }) => {
	const { isCopied, onCopy } = useCopyFeedback(url);

	return (
		<div className="space-y-1.5">
			<Button
				aria-label={isCopied ? t("catalog.share.web-publish.link-copied") : undefined}
				className="w-full"
				onClick={() => void onCopy()}
				startIcon={isCopied ? "check" : "link"}
				type="button"
				variant="primary"
			>
				{t("catalog.share.web-publish.copy-link")}
			</Button>
			<p className="text-xs text-muted-foreground">{t("catalog.share.web-publish.auto-update")}</p>
		</div>
	);
};
