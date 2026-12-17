import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import { Icon } from "@ui-kit/Icon";

export const UnpublishedShare = ({ isOpenSource, onPublish }: { isOpenSource: boolean; onPublish?: () => void }) => (
	<div className="flex flex-col items-center gap-3 pt-8 text-center">
		<div className="rounded-lg bg-secondary-bg p-2 text-muted-foreground">
			<Icon className="size-5" icon="unlink" />
		</div>
		<h3 className="font-medium">{t("catalog.share.unpublished.share-title")}</h3>
		<p className="text-sm text-muted-foreground">{t("catalog.share.unpublished.share-description")}</p>
		<Button className="mt-2 w-full" disabled={!onPublish} onClick={onPublish} variant="primary">
			{isOpenSource ? t("catalog.share.unpublished.publish-git") : t("publish-catalog")}
		</Button>
	</div>
);
