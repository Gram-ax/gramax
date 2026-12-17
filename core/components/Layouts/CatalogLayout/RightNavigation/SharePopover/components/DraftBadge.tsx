import t from "@ext/localization/locale/translate";
import { Badge } from "@ui-kit/Badge";

export const DraftBadge = () => (
	<Badge className="bg-status-warning-bg text-status-warning-fg" focus="high" size="sm">
		{t("catalog.share.share-toggle.access.not-sent")}
	</Badge>
);
