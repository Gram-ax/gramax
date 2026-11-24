import t from "@ext/localization/locale/translate";
import { Alert, AlertDescription, AlertIcon } from "@ui-kit/Alert";

export const SsoGroupLicenseAlert = () => (
	<Alert focus="low" status="warning">
		<AlertIcon icon="circle-alert" />
		<AlertDescription>{t("enterprise.admin.groups.sso-license-alert")}</AlertDescription>
	</Alert>
);
