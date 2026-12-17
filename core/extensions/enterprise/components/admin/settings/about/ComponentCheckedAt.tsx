import Date from "@components/Atoms/Date";
import type { ComponentHealth } from "@ext/enterprise/types/SystemStatus";
import t from "@ext/localization/locale/translate";

export const ComponentCheckedAt = ({ component }: { component: ComponentHealth }) =>
	component.status === "disabled" ? (
		<span>—</span>
	) : component.checkedAt ? (
		<Date date={component.checkedAt} />
	) : (
		<span>{t("enterprise.admin.about.no-data")}</span>
	);
