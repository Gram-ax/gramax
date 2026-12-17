import renderMediaToPng from "@components/Atoms/Image/modalImage/renderMediaToPng";
import Path from "@core/FileProvider/Path/Path";
import ResourceService from "@core-ui/ContextServices/ResourceService/ResourceService";
import downloadResource from "@core-ui/downloadResource";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { canCopyImageToClipboard, tryCopyImageToClipboard } from "@core-ui/utils/clipboard";
import { cn } from "@core-ui/utils/cn";
import type { ArticleProviderType } from "@ext/articleProvider/logic/ArticleProvider";
import t from "@ext/localization/locale/translate";
import { Button, IconButton } from "@ui-kit/Button";
import { FloatingIconButton } from "@ui-kit/FloatingPanel/components/FloatingIconButton";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@ui-kit/Tooltip";
import type { ReactElement } from "react";

interface HeaderProps {
	onClose: (immediately?: boolean) => void;
	zoomImage: (count: number) => void;
	alt?: string;
	src?: string;
	svg?: string;
	downloadSrc?: string;
	resourceId?: string;
	resourceProvider?: ArticleProviderType;
	className?: string;
	isClosing?: boolean;
	modalEdit?: () => void;
	onDownload?: () => void;
}

const TooltipElement = ({ content, children }: { content: ReactElement; children: ReactElement }) => {
	return (
		<Tooltip>
			<TooltipTrigger asChild>{children}</TooltipTrigger>
			<TooltipContent>{content}</TooltipContent>
		</Tooltip>
	);
};

const iconButtonClassName = "text-[hsl(var(--inverse-muted))] hover:text-[hsl(var(--inverse-primary-fg))]";

const CopyImageButton = ({ src, svg }: { src?: string; svg?: string }) => {
	if (!canCopyImageToClipboard()) return null;

	return (
		<TooltipElement content={t("copy-image")}>
			<IconButton
				className={iconButtonClassName}
				icon="copy"
				onClick={() => tryCopyImageToClipboard(renderMediaToPng({ src, svg }))}
				variant="text"
			/>
		</TooltipElement>
	);
};

type DownloadProps = Pick<HeaderProps, "downloadSrc" | "resourceId" | "resourceProvider" | "onDownload">;

const useDownload = ({ downloadSrc, resourceId, resourceProvider, onDownload }: DownloadProps) => {
	const rs = ResourceService.value;
	const apiUrlCreator = useApiUrlCreator();

	const canDownloadResource = downloadSrc && (!rs.id || resourceId);
	return (
		onDownload ??
		(canDownloadResource
			? () => void downloadResource(apiUrlCreator, new Path(downloadSrc), resourceId, resourceProvider)
			: undefined)
	);
};

const Header = (props: HeaderProps): ReactElement => {
	const {
		zoomImage,
		onClose,
		src,
		svg,
		downloadSrc,
		resourceId,
		resourceProvider,
		className,
		modalEdit,
		onDownload,
		isClosing,
	} = props;
	const download = useDownload({ downloadSrc, resourceId, resourceProvider, onDownload });

	return (
		<div
			className={cn(
				"absolute flex items-center top-0 right-0 p-[1em] gap-[0.5em] z-[var(--z-index-article-modal)]",
				{ "data-open": !isClosing, "data-closed": isClosing },
				className,
			)}
		>
			<TooltipProvider>
				{modalEdit && (
					<TooltipElement content={t("edit2")}>
						<IconButton
							className={iconButtonClassName}
							icon="pen"
							onClick={() => modalEdit()}
							variant="text"
						/>
					</TooltipElement>
				)}
				<TooltipElement content={t("zoom-in")}>
					<IconButton
						className={iconButtonClassName}
						icon="zoom-in"
						onClick={() => zoomImage(-1)}
						variant="text"
					/>
				</TooltipElement>
				<TooltipElement content={t("zoom-out")}>
					<IconButton
						className={iconButtonClassName}
						icon="zoom-out"
						onClick={() => zoomImage(1)}
						variant="text"
					/>
				</TooltipElement>
				<CopyImageButton src={src} svg={svg} />
				{download && (
					<TooltipElement content={t("download")}>
						<a
							className="cursor-pointer"
							// biome-ignore lint/a11y/useValidAnchor: it's ok
							onClick={download}
						>
							<IconButton
								aria-label={t("download")}
								className={iconButtonClassName}
								icon="download"
								variant="text"
							/>
						</a>
					</TooltipElement>
				)}
				<TooltipElement content={t("close")}>
					<IconButton className={iconButtonClassName} icon="x" onMouseUp={() => onClose()} variant="text" />
				</TooltipElement>
			</TooltipProvider>
		</div>
	);
};

type GlassHeaderActionsProps = Pick<
	HeaderProps,
	"src" | "svg" | "downloadSrc" | "resourceId" | "resourceProvider" | "modalEdit" | "onDownload"
>;

/** Header actions in a glass window: the main one a worded button, rare ones icons; zoom is on the toolbar below. */
export const GlassHeaderActions = (props: GlassHeaderActionsProps): ReactElement => {
	const { src, svg, downloadSrc, resourceId, resourceProvider, modalEdit, onDownload } = props;
	const download = useDownload({ downloadSrc, resourceId, resourceProvider, onDownload });

	return (
		<>
			{canCopyImageToClipboard() && (
				<FloatingIconButton
					aria-label={t("copy-image")}
					icon="copy"
					onClick={() => tryCopyImageToClipboard(renderMediaToPng({ src, svg }))}
					size="md"
					tooltip={t("copy-image")}
				/>
			)}
			{download && (
				<FloatingIconButton
					aria-label={t("download")}
					icon="download"
					onClick={download}
					size="md"
					tooltip={t("download")}
				/>
			)}
			{modalEdit && (
				<Button className="mx-1" onClick={() => modalEdit()} size="xs" startIcon="pen" variant="outline">
					{t("edit2")}
				</Button>
			)}
		</>
	);
};

export default Header;
