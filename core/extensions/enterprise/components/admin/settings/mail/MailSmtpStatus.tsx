import type { ComponentHealth } from "@ext/enterprise/types/SystemStatus";
import t from "@ext/localization/locale/translate";
import { Alert, AlertDescription, AlertIcon, AlertTitle } from "@ui-kit/Alert";
import { ComponentCheckedAt } from "../about/ComponentCheckedAt";
import { useComponentStatus } from "../about/useComponentStatus";

export const MailSmtpStatus = () => {
	const { snapshot, failed } = useComponentStatus(2000);
	const component = snapshot?.components.find((component) => component.id === "smtp");
	if (failed)
		return (
			<p className="pb-6" role="status">
				{t("enterprise.admin.about.refresh-error")}
			</p>
		);
	if (component?.status !== "unhealthy") return null;
	return <MailSmtpResult component={component} />;
};

const MailSmtpResult = ({ component }: { component: ComponentHealth }) => {
	const issue = component.issue ?? "unavailable";
	return (
		<Alert className="mb-6" role="alert" status="error">
			<AlertIcon icon="circle-alert" />
			<AlertTitle>{t(`enterprise.admin.mail.issues.${issue}.title`)}</AlertTitle>
			<AlertDescription>
				{t(`enterprise.admin.mail.issues.${issue}.hint`)}
				<span className="mt-2 block text-xs text-muted">
					{t("enterprise.admin.about.checked")}: <ComponentCheckedAt component={component} />
				</span>
			</AlertDescription>
		</Alert>
	);
};
