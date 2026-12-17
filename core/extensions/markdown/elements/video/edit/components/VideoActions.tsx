import CaptionToggleButton from "@components/controls/CaptionToggleButton";
import toggleSignature from "@core-ui/toggleSignature";
import t from "@ext/localization/locale/translate";
import VideoCoverActions from "@ext/markdown/elements/video/edit/components/VideoCoverActions";
import isCatalogVideoPath from "@ext/markdown/elements/video/logic/isCatalogVideoPath";
import type { Node } from "@tiptap/pm/model";
import type { NodeViewProps } from "@tiptap/react";
import { Field } from "@ui-kit/Field";
import { GlassToolbarButton, GlassToolbarIcon } from "@ui-kit/GlassToolbar";
import { Input } from "@ui-kit/Input";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-kit/Popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import {
	type Dispatch,
	type KeyboardEvent,
	type ReactElement,
	type RefObject,
	type SetStateAction,
	useRef,
	useState,
} from "react";

interface VideoUpload {
	open: () => void;
	isUploading: boolean;
}

interface VideoActionsProps extends Pick<NodeViewProps, "editor" | "getPos"> {
	hasSignature: boolean;
	signatureRef: RefObject<HTMLTextAreaElement>;
	updateAttributes: (attrs: Record<string, string | null>) => void;
	node: Node;
	setHasSignature: Dispatch<SetStateAction<boolean>>;
	upload: VideoUpload | null;
}

const useLinkDraft = (path: string, onChange: (value: string) => void) => {
	const [open, setOpen] = useState(false);
	const draft = useRef(path);
	const commit = () => {
		if (draft.current !== path) onChange(draft.current);
	};
	const onOpenChange = (next: boolean) => {
		if (next) draft.current = path;
		else commit();
		setOpen(next);
	};
	return {
		open,
		onOpenChange,
		onInput: (value: string | null) => {
			draft.current = value ?? "";
		},
		onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
			if (event.key === "Enter") commit();
			if (event.key === "Escape" && !event.defaultPrevented) {
				// The input can receive Escape before the popover's document listener is registered.
				event.preventDefault();
				onOpenChange(false);
			}
		},
	};
};

const VideoLinkPopover = ({ path, onChange }: { path: string; onChange: (value: string) => void }) => {
	const linkTooltip = t("editor.video.link");
	const { open, onOpenChange, onInput, onKeyDown } = useLinkDraft(path, onChange);

	return (
		<Popover onOpenChange={onOpenChange} open={open}>
			<Tooltip>
				<TooltipTrigger asChild>
					<PopoverTrigger asChild>
						<GlassToolbarButton aria-label={linkTooltip} focusable>
							<GlassToolbarIcon icon="link" />
						</GlassToolbarButton>
					</PopoverTrigger>
				</TooltipTrigger>
				<TooltipContent>{linkTooltip}</TooltipContent>
			</Tooltip>
			<PopoverContent align="start" className="w-80 max-w-[calc(100vw-1rem)] p-3" side="top" sideOffset={8}>
				<Field
					control={({ id }) => (
						<Input
							autoCapitalize="none"
							defaultValue={path}
							id={id}
							onChange={(event) => onInput(event.target.value)}
							onKeyDown={onKeyDown}
							placeholder="https://youtu.be/..."
							spellCheck={false}
							type="url"
							variant="panel"
						/>
					)}
					description={t("editor.video.link-description")}
					layout="vertical"
					title={linkTooltip}
				/>
			</PopoverContent>
		</Popover>
	);
};

const VideoFileButton = ({ upload }: { upload: VideoUpload }) => {
	const chooseFileTooltip = t("editor.video.choose-file");

	return (
		<GlassToolbarButton
			aria-label={chooseFileTooltip}
			disabled={upload.isUploading}
			focusable
			onClick={upload.open}
			tooltipText={chooseFileTooltip}
		>
			<GlassToolbarIcon icon="file-video" />
		</GlassToolbarButton>
	);
};

const VideoOriginalLink = ({ path }: { path: string }) => {
	const originalTooltip = t("goto-original");

	return (
		<GlassToolbarButton aria-label={originalTooltip} asChild focusable tooltipText={originalTooltip}>
			<a href={path} rel="noreferrer" target="_blank">
				<GlassToolbarIcon icon="external-link" />
			</a>
		</GlassToolbarButton>
	);
};

const VideoActions = (props: VideoActionsProps): ReactElement => {
	const { editor, getPos, node, hasSignature, setHasSignature, signatureRef, updateAttributes, upload } = props;
	const signatureTooltip = t("signature");
	const path: string = node.attrs.path;
	const isCatalogFile = isCatalogVideoPath(path);
	const isExternalLink = !!path && !isCatalogFile;

	const addSignature = () => {
		setHasSignature((prev) => toggleSignature(prev, signatureRef.current, updateAttributes));
	};

	const onChange = (value: string) => {
		const dropsCover = !!node.attrs.cover && !isCatalogVideoPath(value);
		updateAttributes(dropsCover ? { path: value, cover: null } : { path: value });
	};

	return (
		<>
			<VideoLinkPopover onChange={onChange} path={path} />
			{upload && <VideoFileButton upload={upload} />}
			{isCatalogFile && <VideoCoverActions cover={node.attrs.cover} editor={editor} getPos={getPos} />}
			{isExternalLink && <VideoOriginalLink path={path} />}
			<CaptionToggleButton
				active={hasSignature}
				caption={node.attrs.title}
				onToggle={addSignature}
				tooltipText={signatureTooltip}
			/>
		</>
	);
};

export default VideoActions;
