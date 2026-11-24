import t from "@ext/localization/locale/translate";
import type { VideoConversionBlock } from "@ext/markdown/elements/video/edit/logic/media/videoConversionSupport";
import type { VideoProblem } from "@ext/markdown/elements/video/edit/logic/media/videoPlan";
import useVideoConversion, {
	percentOf,
	type VideoConversionState,
} from "@ext/markdown/elements/video/edit/logic/useVideoConversion";
import VideoDocsLink from "@ext/markdown/elements/video/render/components/VideoDocsLink";
import { AlertProgressConfirm } from "@ui-kit/AlertDialog";
import { useCallback } from "react";

export type VideoProblemAnswer = { kind: "upload" } | { kind: "converted"; file: File };

export interface VideoProblemDialogProps {
	file: File;
	problem: VideoProblem;
	conversionBlock: VideoConversionBlock | null;
	onClose: (answer: VideoProblemAnswer | null) => void;
}

const titleOf = (problem: VideoProblem) => {
	if (problem === "no-video") return t("editor.video.error.no-video.title");
	return problem === "hevc" ? t("editor.video.error.codec.sound-only") : t("editor.video.error.codec.no-picture");
};

const blockOf = (conversionBlock: VideoConversionBlock | null, conversion: VideoConversionState) =>
	conversionBlock ?? (conversion.kind === "unavailable" ? "unavailable" : null);

const conversionNoteOf = (block: VideoConversionBlock | null, conversion: VideoConversionState) => {
	if (block) return t(`editor.video.error.codec.convert-blocked.${block}`);
	if (conversion.kind === "failed") return t("editor.video.error.codec.convert-failed");
	return null;
};

const VideoProblemDialog = ({ file, problem, conversionBlock, onClose }: VideoProblemDialogProps) => {
	const onConverted = useCallback((converted: File) => onClose({ kind: "converted", file: converted }), [onClose]);
	const { state, start, stop } = useVideoConversion(file, onConverted);
	const offersConversion = problem !== "no-video";
	const block = blockOf(conversionBlock, state);
	const note = conversionNoteOf(block, state);
	const percent = state.kind === "running" ? percentOf(state.progress) : undefined;

	return (
		<AlertProgressConfirm
			cancelText={t("cancel")}
			confirmDisabled={!!block}
			confirmText={offersConversion ? t("editor.video.error.codec.convert") : undefined}
			description={
				<p>
					<span>
						{offersConversion ? t("editor.video.error.codec.body") : t("editor.video.error.no-video.body")}
					</span>{" "}
					<VideoDocsLink />
				</p>
			}
			icon="triangle-alert"
			note={note && <p>{note}</p>}
			onCancel={() => onClose(null)}
			onConfirm={offersConversion ? () => void start() : undefined}
			onSecondary={() => onClose({ kind: "upload" })}
			onStop={stop}
			open
			progress={percent}
			progressText={percent !== undefined && t("editor.video.error.codec.converting", { percent })}
			running={state.kind === "running"}
			secondaryText={t("editor.video.error.codec.upload")}
			status="warning"
			stopText={t("editor.video.error.codec.convert-stop")}
			title={titleOf(problem)}
		/>
	);
};

export default VideoProblemDialog;
