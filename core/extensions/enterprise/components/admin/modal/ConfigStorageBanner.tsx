import Date from "@components/Atoms/Date";
import type { DateType } from "@core-ui/utils/dateUtils";
import { useConfigStorageStatus } from "@ext/enterprise/components/admin/contexts/ConfigStorageStatusContext";
import t from "@ext/localization/locale/translate";
import { Alert, AlertDescription, AlertIcon, AlertTitle } from "@ui-kit/Alert";
import { Collapsible, CollapsibleButtonTrigger, CollapsibleContent } from "@ui-kit/Collapsible";
import { useState } from "react";

const OutageDetails = ({ since }: { since: DateType }) => {
	const [open, setOpen] = useState(false);

	return (
		<Collapsible className="mt-2" onOpenChange={setOpen} open={open}>
			<CollapsibleButtonTrigger open={open}>
				{t("enterprise.admin.storage-banner.details")}
			</CollapsibleButtonTrigger>
			<CollapsibleContent className="mt-2 space-y-1">
				<p>{t("enterprise.admin.storage-banner.cause")}</p>
				<p>
					{t("enterprise.admin.storage-banner.since")} <Date date={since} />
				</p>
			</CollapsibleContent>
		</Collapsible>
	);
};

export const ConfigStorageBanner = () => {
	const { unavailableSince } = useConfigStorageStatus();
	if (!unavailableSince) return null;

	return (
		<Alert focus="high" role="alert" status="warning">
			<AlertIcon icon="alert-triangle" />
			<AlertTitle>{t("enterprise.admin.storage-banner.title")}</AlertTitle>
			<AlertDescription>
				<p>{t("enterprise.admin.storage-banner.description")}</p>
				<OutageDetails since={unavailableSince} />
			</AlertDescription>
		</Alert>
	);
};
