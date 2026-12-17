import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import ErrorCode from "@ext/errorHandlers/model/ErrorCode";
import DiagnosticsFailed from "@ext/loggers/diagnostics/components/DiagnosticsFailed";
import DiagnosticsSent from "@ext/loggers/diagnostics/components/DiagnosticsSent";
import SendDiagnosticsConfirm from "@ext/loggers/diagnostics/components/SendDiagnosticsConfirm";
import saveDiagnosticsArchive from "@ext/loggers/diagnostics/logic/saveDiagnosticsArchive";
import { stopDiagnostics } from "@ext/loggers/diagnostics/logic/sessionDiagnostics";
import uploadDiagnostics from "@ext/loggers/diagnostics/logic/uploadDiagnostics";
import { useState } from "react";

type Stage = { name: "confirm" | "sending" | "failed" } | { name: "sent"; id: string };

/** Shown from the moment the reader asks to send until they close the result. Nothing leaves before they confirm. */
export const SendDiagnosticsFlow = ({ onClose, receiverUrl }: { onClose: () => void; receiverUrl: string }) => {
	const [stage, setStage] = useState<Stage>({ name: "confirm" });

	// A receiver that did not take the logs is `null`; anything thrown is a bug, not the server's answer.
	const failUnexpectedly = (error: unknown) => {
		onClose();
		ErrorConfirmService.notify(new DefaultError(null, error as Error, { errorCode: ErrorCode.CommandFailed }));
	};

	const send = async () => {
		setStage({ name: "sending" });
		const id = await uploadDiagnostics(receiverUrl).catch(failUnexpectedly);
		if (id === undefined) return;
		if (!id) return setStage({ name: "failed" });
		setStage({ name: "sent", id });
		await stopDiagnostics();
	};

	if (stage.name === "sent") return <DiagnosticsSent id={stage.id} onDone={onClose} />;
	if (stage.name === "failed")
		return (
			<DiagnosticsFailed
				onClose={onClose}
				onSave={() => {
					void saveDiagnosticsArchive().then(onClose, failUnexpectedly);
				}}
			/>
		);
	return <SendDiagnosticsConfirm onCancel={onClose} onSend={() => void send()} sending={stage.name === "sending"} />;
};

export default SendDiagnosticsFlow;
