import RichText from "@components/Atoms/RichText/RichText";
import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import type { GesErrorCode } from "@ext/enterprise/errors/GesError";
import { getGesErrorDescription, getGesErrorTitle } from "@ext/enterprise/errors/getGesErrorText";
import t from "@ext/localization/locale/translate";
import { InlineError } from "@ui-kit/InlineError";

interface GesErrorBlockProps {
	code: GesErrorCode;
	/** The server the page talks to, named in the error text. */
	serverUrl: string;
	onRetry?: () => void;
	className?: string;
}

/** Pads itself by default: it sits directly in the tab body. */
export function GesErrorBlock({ code, serverUrl, onRetry, className }: GesErrorBlockProps) {
	return (
		<div className={className ?? "p-6"}>
			<InlineError
				action={onRetry ? { text: t("try-again"), onClick: onRetry } : undefined}
				title={getGesErrorTitle(code)}
			>
				<RichText text={getGesErrorDescription(code, serverUrl)} />
			</InlineError>
		</div>
	);
}

export function TabErrorBlock(props: Omit<GesErrorBlockProps, "serverUrl">) {
	const { gesUrl } = useSettings();
	return <GesErrorBlock {...props} serverUrl={gesUrl} />;
}
