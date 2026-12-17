import { useApi } from "@core-ui/hooks/useApi";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { formatBytes, formatSpeed } from "@core-ui/utils/formatBytes";
// biome-ignore lint/style/noRestrictedImports: legacy styled component, migrate to Tailwind later
import styled from "@emotion/styled";
import type { RemoteProgress, RemoteProgressPercentage } from "@ext/git/core/GitCommands/model/GitCommandsModel";
import t from "@ext/localization/locale/translate";
import { IconButton } from "@ui-kit/Button";
import { Divider } from "@ui-kit/Divider";
import { Progress } from "@ui-kit/Progress";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { useCallback } from "react";

const collectProgressInfo = (data: RemoteProgress) => {
	if (!data) return "";

	if (data.type === "chunkedTransfer") {
		if (data.data.transfer.type === "indexingDeltas")
			return t("git.clone.indexing-deltas")
				.replace("{indexed}", data.data.transfer.data.indexed)
				.replace("{total}", data.data.transfer.data.total);

		if (data.data.transfer.type === "receivingObjects")
			return t("git.clone.receiving-objects")
				.replace("{received}", data.data.transfer.data.received)
				.replace("{indexed}", data.data.transfer.data.indexed)
				.replace("{total}", data.data.transfer.data.total);
	}

	if (data.type === "checkout")
		return t("git.clone.checkout")
			.replace("{checkouted}", data.data.checkouted)
			.replace("{total}", data.data.total);

	if (data.type === "sideband") return data.data.remoteText;

	if (data.type === "lfs")
		return t("git.clone.lfs")
			.replace("{handledObjects}", data.data.objectsHandled)
			.replace("{totalObjects}", data.data.totalObjects)
			.replace("{bytesHandled}", formatBytes(data.data.bytesHandled))
			.replace("{totalBytes}", formatBytes(data.data.totalBytes));
};

const formatProgressSpeed = (data: RemoteProgress): string => {
	if (!data) return "";
	if (data.type !== "chunkedTransfer" && data.type !== "download" && data.type !== "lfs") return "";

	return formatSpeed(data.data.downloadSpeedBytes);
};

const formatCollectedBytes = (data: RemoteProgress): string => {
	if (!data) return "";
	if (data.type !== "chunkedTransfer" && data.type !== "download" && data.type !== "lfs") return "";

	if (data.type === "lfs") return formatBytes(data.data.bytesHandled);
	return formatBytes(data.data.bytes);
};

const resolveLabelText = (data: RemoteProgress, isWeb: boolean) => {
	if (!data?.type) return t("git.clone.progress.wait");

	if (data.type === "queue") return t("git.clone.progress.queue");
	if (data.type === "waiting-server") return t("git.clone.progress.wait");
	if (data.type === "started") return isWeb ? t("git.clone.progress.downloading") : t("git.clone.progress.wait");
	if (data.type === "finish") return t("git.clone.progress.finish");
	if (
		isWeb &&
		(data.type === "sideband" ||
			data.type === "chunkedTransfer" ||
			data.type === "download" ||
			data.type === "download-no-progress")
	)
		return t("git.clone.progress.downloading");

	if (data.type === "checkout") return t("git.clone.progress.checkout");
	return "";
};

export type CloneProgressProps = {
	/** The operation the cross cancels; absent where the progress cannot be cancelled. */
	operationId?: string;
	/** Whether the user may cancel it; the server refuses the others. */
	canCancel: boolean;
	progress: RemoteProgressPercentage;
	isCancel?: boolean;
	setIsCancel?: (isCancel: boolean) => void;
	className?: string;
};

interface ProgressBlockProps {
	title: string;
	speed?: string;
	total?: string;
	indeterminate?: boolean;
	value?: number;
	onCancel?: () => void;
}

const ProgressBlock = ({ indeterminate, title, onCancel, value, speed, total }: ProgressBlockProps) => {
	return (
		<div className="flex w-full flex-col gap-1 max-w-full overflow-hidden" data-qa="loader">
			<div className="flex items-center gap-2 justify-between">
				<div className="flex items-center justify-between gap-1" style={{ maxWidth: "85%" }}>
					<div className="text-xs text-primary-fg font-normal whitespace-nowrap">{title}</div>
					{total && (
						<>
							{title && <Divider className="h-3" orientation="vertical" />}
							<div className="text-xs truncate text-primary-fg font-normal">{total}</div>
						</>
					)}
					{speed && (
						<>
							<Divider className="h-3" orientation="vertical" />
							<div className="text-xs truncate text-primary-fg font-normal">{speed}</div>
						</>
					)}
				</div>
				<div className="flex items-center w-full justify-end">
					{onCancel && (
						<IconButton
							aria-label={t("cancel")}
							icon="x"
							onClick={onCancel}
							size="sm"
							style={{ padding: "0", height: "auto" }}
							variant="text"
						/>
					)}
				</div>
			</div>
			<Progress indeterminate={indeterminate} size="sm" value={Math.min(value ?? 0, 100)} />
		</div>
	);
};

const CloneProgress = (props: CloneProgressProps) => {
	const { operationId, canCancel, progress, isCancel, setIsCancel, className } = props;

	const { call: cancelOperation } = useApi({
		url: (api) => api.getOperationCancelUrl(operationId),
	});

	const { isWeb } = usePlatform();

	const handleCancel = useCallback(async () => {
		if (!setIsCancel || isCancel || !progress?.cancellable) return;

		await cancelOperation();
	}, [setIsCancel, cancelOperation, isCancel, progress?.cancellable]);

	const tooltipContent = collectProgressInfo(progress);

	const title = resolveLabelText(progress, isWeb);
	const total = !title ? formatCollectedBytes(progress) : undefined;
	const speed = isWeb ? undefined : formatProgressSpeed(progress);

	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<div className={className}>
					{isCancel ? (
						<ProgressBlock indeterminate title={t("git.clone.progress.cancel")} />
					) : (
						<ProgressBlock
							indeterminate={!progress?.percentage}
							onCancel={canCancel && operationId ? handleCancel : undefined}
							speed={speed}
							title={title}
							total={total}
							value={progress?.percentage}
						/>
					)}
				</div>
			</TooltipTrigger>
			{tooltipContent && (
				<TooltipContent>
					<div>{tooltipContent}</div>
				</TooltipContent>
			)}
		</Tooltip>
	);
};

export default styled(CloneProgress)`
	span {
		font-size: 11px !important;
	}

	width: 100%;
`;
