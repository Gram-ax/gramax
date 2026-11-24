import RichText from "@components/Atoms/RichText/RichText";
import type { AlertMessageState } from "@ext/enterprise/components/admin/hooks/useAlertMessage";
import { ErrorDialog } from "@ext/errorHandlers/client/components/ErrorDialog";
import t from "@ext/localization/locale/translate";
import { Badge } from "@ui-kit/Badge";
import { Dialog } from "@ui-kit/Dialog";
import { useState } from "react";

interface ConnectionErrorBadgeProps {
	alert?: AlertMessageState;
}

export const ConnectionErrorBadge = ({ alert }: ConnectionErrorBadgeProps) => {
	const [isOpen, setIsOpen] = useState(false);

	if (!alert?.isShown) return null;

	return (
		<>
			<Badge
				className="cursor-pointer transition-colors hover:bg-status-error-bg-hover"
				onClick={() => setIsOpen(true)}
				startIcon="circle-alert"
				status="error"
			>
				{alert.badge ?? t("enterprise.admin.errors.causes.unknown")}
			</Badge>
			<Dialog onOpenChange={setIsOpen} open={isOpen}>
				<ErrorDialog kind="notice" onCancelClick={() => setIsOpen(false)} title={alert.title}>
					<RichText text={alert.message} />
				</ErrorDialog>
			</Dialog>
		</>
	);
};
