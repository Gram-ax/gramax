import t from "@ext/localization/locale/translate";
import { Badge } from "@ui-kit/Badge";

export const ArchivedBadge = () => (
	<Badge focus="low" size="sm" status="warning">
		{t("enterprise.admin.groups.archive.badge")}
	</Badge>
);
