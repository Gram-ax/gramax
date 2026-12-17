import type Path from "@core/FileProvider/Path/Path";
import safeDecode from "@core/utils/safeDecode";
import downloadResource from "@core-ui/downloadResource";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { cn } from "@core-ui/utils/cn";
import { formatBytes } from "@core-ui/utils/formatBytes";
import t from "@ext/localization/locale/translate";
import { useFilePreviewModalContext } from "@ext/markdown/elements/file/edit/components/Preview/FilePreviewModalContext";
import { IconButton } from "@ui-kit/Button";
import { previewModalStyles } from "@ui-kit/Dialog/previewModalStyles";
import { Icon } from "@ui-kit/Icon";
import type { ReactElement } from "react";

const getFileTypeLabel = (path: Path) => {
	const extension = path.extension?.toUpperCase();
	return extension || t("file-preview.file");
};

const getFileIcon = (path: Path) => {
	const extension = path.extension?.toLowerCase();
	if (extension === "xls" || extension === "xlsx") return "table";
	if (["gif", "jpeg", "jpg", "png", "webp"].includes(extension)) return "image";
	return "file-text";
};

export const FilePreviewModalHeader = (): ReactElement => {
	const { closeModal, file, openInSupportedApp, path, downloadResource: download } = useFilePreviewModalContext();
	const apiUrlCreator = useApiUrlCreator();
	const { isTauri } = usePlatform();
	const fileSize = file.size ? formatBytes(file.size, 1) : null;

	return (
		<header className={previewModalStyles.header}>
			<div className="flex min-w-0 items-center gap-3">
				<div className={previewModalStyles.icon}>
					<Icon icon={getFileIcon(path)} />
				</div>
				<div className="min-w-0">
					<h2 className={cn("overflow-hidden text-ellipsis whitespace-nowrap", previewModalStyles.title)}>
						{safeDecode(path.name)}
					</h2>
					<div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] leading-[1.3] text-muted">
						<span>{getFileTypeLabel(path)}</span>
						{fileSize && (
							<>
								<span className="text-muted-foreground">•</span>
								<span>{fileSize}</span>
							</>
						)}
					</div>
				</div>
			</div>
			<div className="flex shrink-0 items-center gap-1.5">
				{isTauri && openInSupportedApp && (
					<IconButton
						aria-label={t("open-in-supported-app").toString()}
						icon="external-link"
						onClick={openInSupportedApp}
						title={t("open-in-supported-app").toString()}
						type="button"
						variant="text"
					/>
				)}
				<IconButton
					aria-label={t("download").toString()}
					icon="download"
					onClick={download ?? (() => downloadResource(apiUrlCreator, path))}
					title={t("download").toString()}
					type="button"
					variant="text"
				/>
				<IconButton
					aria-label={t("close").toString()}
					icon="x"
					onClick={closeModal}
					title={t("close").toString()}
					type="button"
					variant="text"
				/>
			</div>
		</header>
	);
};
