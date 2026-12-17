import t from "@ext/localization/locale/translate";
import { tCode } from "@ext/localization/locale/translateTemplate";
import { Alert, AlertDescription, AlertIcon, AlertTitle } from "@ui-kit/Alert";
import { Button } from "@ui-kit/Button";
import { useSyncExternalStore } from "react";
import { getCertificateApproval, subscribeToCertificateApproval } from "../../browser/certificateApproval";
import useChatStore from "../store/ChatStore";

export const CertificateApprovalMessage = () => {
	const sessionId = useChatStore((state) => state.activeSessionId);
	const approval = useSyncExternalStore(
		subscribeToCertificateApproval,
		() => getCertificateApproval(sessionId),
		() => null,
	);
	if (!approval) return null;

	const { host, answer } = approval;
	return (
		<Alert className="mb-2 min-w-0 shrink-0 pb-4" focus="low" status="warning">
			<AlertIcon icon="triangle-alert" />
			<div className="col-start-2 flex min-w-0 flex-col gap-1.5">
				<AlertTitle className="font-normal line-clamp-none">{t("agent.certificate.title")}</AlertTitle>
				<AlertDescription className="break-words">
					<p>{tCode("agent.certificate.description", { host })}</p>
				</AlertDescription>
				<div className="mt-2 flex flex-wrap justify-end gap-2">
					<Button onClick={() => answer(false)} size="sm" type="button" variant="outline">
						{t("agent.certificate.decline")}
					</Button>
					<Button onClick={() => answer(true)} size="sm" status="warning" type="button" variant="primary">
						{t("agent.certificate.allow")}
					</Button>
				</div>
			</div>
		</Alert>
	);
};
