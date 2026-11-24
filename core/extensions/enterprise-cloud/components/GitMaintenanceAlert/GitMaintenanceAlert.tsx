import { GesCloudApi } from "@ext/enterprise-cloud/GesCloudApi";
import t from "@ext/localization/locale/translate";
import { Alert, AlertDescription, AlertIcon, AlertTitle } from "@ui-kit/Alert";
import { useEffect, useState } from "react";

export const GitMaintenanceAlert = ({ gesCloudUrl, className }: { gesCloudUrl: string; className?: string }) => {
	const [gitMaintenance, setGitMaintenance] = useState(false);

	useEffect(() => {
		const controller = new AbortController();
		void new GesCloudApi(gesCloudUrl)
			.getStatus(controller.signal)
			.then((status) => setGitMaintenance(status.gitMaintenance))
			.catch(() => {});
		return () => controller.abort();
	}, [gesCloudUrl]);

	if (!gitMaintenance) return null;

	return (
		<div className={className}>
			<Alert data-qa="git-maintenance-alert" focus="high" role="alert" status="warning">
				<AlertIcon icon="alert-triangle" />
				<AlertTitle>{t("enterprise-cloud.git-maintenance-alert.title")}</AlertTitle>
				<AlertDescription>{t("enterprise-cloud.git-maintenance-alert.description")}</AlertDescription>
			</Alert>
		</div>
	);
};
