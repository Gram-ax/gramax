import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";

export interface SendDiagnosticsButtonProps {
	/** Turns recording on: the app reloads into the raised level. */
	onEnable: () => void;
	onSend: () => void;
	recording?: boolean;
}

export const SendDiagnosticsButton = ({ onEnable, onSend, recording = false }: SendDiagnosticsButtonProps) => (
	// A narrow dialog stacks its footer buttons at full width.
	<Button className="w-full lg:w-auto" onClick={recording ? onSend : onEnable} variant="outline">
		{recording ? t("app-settings.diagnostics.send") : t("app-settings.diagnostics.enable")}
	</Button>
);

export default SendDiagnosticsButton;
