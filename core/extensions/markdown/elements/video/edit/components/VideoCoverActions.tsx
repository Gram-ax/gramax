import t from "@ext/localization/locale/translate";
import useVideoCoverFile from "@ext/markdown/elements/video/edit/logic/useVideoCoverFile";
import type { NodeViewProps } from "@tiptap/react";
import { GlassToolbarButton, GlassToolbarIcon } from "@ui-kit/GlassToolbar";

interface VideoCoverActionsProps extends Pick<NodeViewProps, "editor" | "getPos"> {
	cover: string | null;
}

const VideoCoverActions = ({ editor, getPos, cover }: VideoCoverActionsProps) => {
	const coverFile = useVideoCoverFile({ editor, getPos });
	if (!coverFile) return null;

	const chooseTooltip = cover ? t("editor.video.cover.replace") : t("editor.video.cover.add");
	const deleteTooltip = t("editor.video.cover.delete");

	return (
		<>
			<GlassToolbarButton
				aria-label={chooseTooltip}
				focusable
				onClick={coverFile.open}
				tooltipText={chooseTooltip}
			>
				<GlassToolbarIcon icon={cover ? "image-up" : "image-plus"} />
			</GlassToolbarButton>
			{cover && (
				<GlassToolbarButton
					aria-label={deleteTooltip}
					focusable
					onClick={coverFile.remove}
					tooltipText={deleteTooltip}
				>
					<GlassToolbarIcon icon="image-minus" />
				</GlassToolbarButton>
			)}
			<input {...coverFile.inputProps} hidden type="file" />
		</>
	);
};

export default VideoCoverActions;
