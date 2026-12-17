import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";

export interface SendDiagnosticsButtonProps {
	/** Turns recording on: the app switches to the raised level. */
	onEnable: () => void;
	onSend: () => void;
	recording?: boolean;
}

// A narrow dialog stacks its footer buttons at full width.
const className = "w-full lg:w-auto";

/** Logs exist without a recording, so they can always be sent; a recording adds the steps of each operation. */
export const SendDiagnosticsButton = ({ onEnable, onSend, recording = false }: SendDiagnosticsButtonProps) => (
	<>
		{!recording && (
			<Button className={className} onClick={onEnable} variant="ghost">
				{t("app-settings.diagnostics.enable")}
			</Button>
		)}
		<Button className={className} onClick={onSend} variant="outline">
			{recording ? t("app-settings.diagnostics.send") : t("app-settings.diagnostics.send-logs")}
		</Button>
	</>
);

export default SendDiagnosticsButton;
