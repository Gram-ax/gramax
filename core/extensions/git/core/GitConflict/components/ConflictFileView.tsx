import type { ConflictFileSide } from "@app/commands/versionControl/mergeConflict/getFileConflict";
import DiffFileInput from "@components/Atoms/FileInput/DiffFileInput/DiffFileInput";
import Path from "@core/FileProvider/Path/Path";
import { cn } from "@core-ui/utils/cn";
import { formatBytes } from "@core-ui/utils/formatBytes";
import { IMG_FILE_TYPES } from "@ext/git/actions/Publish/model/consts";
import type { IncomingCommit } from "@ext/git/core/GitConflict/model/ArticleConflict";
import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import { Loader } from "@ui-kit/Loader";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import { type ReactNode, useState } from "react";

export type ConflictFileSideChoice = "mine" | "incoming";

export interface ConflictFileViewProps {
	path: string;
	mine: ConflictFileSide | null;
	incoming: ConflictFileSide | null;
	incomingCommit: IncomingCommit | null;
	date?: string | null;
	/** Names the two versions instead of «yours → from the repository». */
	caption?: string;
	selectedSide?: ConflictFileSideChoice | null;
	resolvingSide?: ConflictFileSideChoice | null;
	/** Without it the view only compares: there is nothing here to resolve. */
	onResolve?: (side: ConflictFileSideChoice) => void;
}

const SideCard = ({
	action,
	disabled,
	loading,
	onResolve,
	selected,
	side,
	subtitle,
	title,
}: {
	action: string;
	disabled?: boolean;
	loading?: boolean;
	onResolve?: () => void;
	selected?: boolean;
	side: ConflictFileSide | null;
	subtitle?: ReactNode;
	title: string;
}) => (
	<div className="flex min-w-0 flex-1 flex-col gap-3 rounded-xl border border-solid border-secondary-border bg-secondary-bg p-2">
		<div className="flex flex-col gap-0.5 px-1 pt-0.5">
			<span className="text-sm font-medium text-primary-fg">{title}</span>
			{subtitle && <span className="text-xs text-muted">{subtitle}</span>}
		</div>
		{side ? (
			<dl className="m-0 flex flex-col gap-1 px-1 text-sm text-primary-fg">
				<div className="flex justify-between gap-2">
					<dt className="text-muted">{t("diff.conflict.file-size")}</dt>
					<dd className="m-0 tabular-nums">{formatBytes(side.size)}</dd>
				</div>
				<div className="flex justify-between gap-2">
					<dt className="text-muted">{t("diff.conflict.file-hash")}</dt>
					<dd className="m-0 font-mono">{side.oid.slice(0, 7)}</dd>
				</div>
			</dl>
		) : (
			<span className="px-1 text-sm text-muted">{t("diff.conflict.file-absent")}</span>
		)}
		{onResolve && (
			<Button
				aria-pressed={selected}
				className="mt-auto w-full rounded-sm"
				disabled={disabled}
				onClick={onResolve}
				variant={selected ? "primary" : "outline"}
			>
				{loading && <Loader size="sm" />}
				{action}
			</Button>
		)}
	</div>
);

const ImageSideCard = ({
	action,
	date,
	disabled,
	loading,
	onResolve,
	path,
	selected,
	side,
	title,
}: {
	action: string;
	date?: string | null;
	disabled?: boolean;
	loading?: boolean;
	onResolve?: () => void;
	path: string;
	selected?: boolean;
	side: ConflictFileSide | null;
	title: string;
}) => {
	const [failedUrl, setFailedUrl] = useState<string | null>(null);
	const canRenderImage = Boolean(side?.imageUrl && failedUrl !== side.imageUrl);

	return (
		<div className="flex min-w-0 flex-col gap-3 rounded-xl border border-solid border-secondary-border bg-secondary-bg p-2">
			<div className="flex min-w-0 items-center justify-between gap-2 px-1 pt-0.5 text-sm leading-5">
				<TextOverflowTooltip className="min-w-0 flex-1 leading-5 font-medium text-primary-fg">
					{title}
				</TextOverflowTooltip>
				{date && <span className="shrink-0 text-xs leading-5 font-normal text-muted">{date}</span>}
			</div>
			{!side ? (
				<div className="flex h-44 items-center justify-center rounded-sm border border-dashed border-secondary-border p-3 text-center text-sm text-muted sm:h-60">
					{t("diff.conflict.file-absent")}
				</div>
			) : side.loading ? (
				<div aria-busy="true" className="h-44 animate-pulse rounded-sm bg-primary-bg sm:h-60" />
			) : canRenderImage ? (
				<div className="flex h-44 items-center justify-center overflow-hidden rounded-sm bg-primary-bg p-2 sm:h-60">
					<img
						alt={`${title}: ${path}`}
						className="max-h-full max-w-full object-contain"
						onError={() => setFailedUrl(side.imageUrl ?? null)}
						src={side.imageUrl}
					/>
				</div>
			) : (
				<div className="flex h-44 items-center justify-center rounded-sm border border-dashed border-secondary-border p-3 text-center text-sm text-muted sm:h-60">
					{t("diff.conflict.preview-unavailable")}
				</div>
			)}
			{onResolve && (
				<Button
					aria-pressed={selected}
					className="mt-auto w-full rounded-sm"
					disabled={disabled}
					onClick={onResolve}
					variant={selected ? "primary" : "outline"}
				>
					{loading && <Loader size="sm" />}
					{action}
				</Button>
			)}
		</div>
	);
};

export const ConflictFileView = ({
	caption,
	date,
	incoming,
	incomingCommit,
	mine,
	onResolve,
	path,
	resolvingSide,
	selectedSide,
}: ConflictFileViewProps) => {
	const sideBySide = typeof mine?.content === "string" || typeof incoming?.content === "string";
	const mineSelected = selectedSide !== undefined ? selectedSide === "mine" : undefined;
	const incomingSelected = selectedSide !== undefined ? selectedSide === "incoming" : undefined;
	const isResolving = Boolean(resolvingSide);
	const ext = new Path(path).extension?.toLowerCase() ?? "";
	const isImage =
		!sideBySide && (Boolean(ext && IMG_FILE_TYPES.includes(ext)) || Boolean(mine?.imageUrl || incoming?.imageUrl));

	const header = (
		<div className="flex min-w-0 flex-col">
			<h1 className="m-0 min-w-0 break-words wrap-anywhere text-lg font-semibold text-primary-fg">{path}</h1>
			{sideBySide && (caption || incomingCommit) && (
				<span className="flex flex-wrap items-center gap-2 text-sm text-muted">
					{caption ? (
						<span>{caption}</span>
					) : (
						<>
							<span>{`${t("diff.conflict.yours")} → ${t("diff.conflict.from-repository")}`}</span>
							<span>{incomingCommit.authorName}</span>
							{date && <span>{date}</span>}
						</>
					)}
				</span>
			)}
		</div>
	);

	if (sideBySide) {
		return (
			<div className="flex h-full w-full flex-col gap-4 p-4">
				{header}
				<div className="min-h-0 flex-1 overflow-hidden rounded-lg border border-solid border-secondary-border">
					<DiffFileInput
						containerStyles={{ padding: "0" }}
						height="100%"
						modified={incoming?.content ?? ""}
						options={{
							glyphMargin: false,
							readOnly: true,
							renderSideBySide: true,
							scrollBeyondLastLine: false,
						}}
						original={mine?.content ?? ""}
					/>
				</div>
				{onResolve && (
					<div className="flex flex-wrap justify-center gap-2 self-center">
						<Button
							aria-pressed={mineSelected}
							disabled={isResolving}
							onClick={() => onResolve("mine")}
							variant={mineSelected ? "primary" : "outline"}
						>
							{resolvingSide === "mine" && <Loader size="sm" />}
							{t("diff.conflict.take-mine")}
						</Button>
						<Button
							aria-pressed={incomingSelected}
							disabled={isResolving}
							onClick={() => onResolve("incoming")}
							variant={incomingSelected ? "primary" : "outline"}
						>
							{resolvingSide === "incoming" && <Loader size="sm" />}
							{t("diff.conflict.take-from-repository")}
						</Button>
					</div>
				)}
			</div>
		);
	}

	return (
		<div className="flex h-full w-full flex-col overflow-y-auto p-4">
			<div
				className={cn(
					"mx-auto my-auto flex w-full min-w-0 flex-col gap-4",
					isImage ? "max-w-4xl" : "max-w-2xl",
				)}
			>
				{header}
				{isImage ? (
					<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
						<ImageSideCard
							action={t("diff.conflict.take-mine")}
							disabled={isResolving}
							loading={resolvingSide === "mine"}
							onResolve={onResolve ? () => onResolve("mine") : undefined}
							path={path}
							selected={mineSelected}
							side={mine}
							title={t("diff.conflict.yours")}
						/>
						<ImageSideCard
							action={t("diff.conflict.take-from-repository")}
							date={date}
							disabled={isResolving}
							loading={resolvingSide === "incoming"}
							onResolve={onResolve ? () => onResolve("incoming") : undefined}
							path={path}
							selected={incomingSelected}
							side={incoming}
							title={incomingCommit?.authorName || t("diff.conflict.from-repository")}
						/>
					</div>
				) : (
					<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
						<SideCard
							action={t("diff.conflict.take-mine")}
							disabled={isResolving}
							loading={resolvingSide === "mine"}
							onResolve={onResolve ? () => onResolve("mine") : undefined}
							selected={mineSelected}
							side={mine}
							title={t("diff.conflict.yours")}
						/>
						<SideCard
							action={t("diff.conflict.take-from-repository")}
							disabled={isResolving}
							loading={resolvingSide === "incoming"}
							onResolve={onResolve ? () => onResolve("incoming") : undefined}
							selected={incomingSelected}
							side={incoming}
							subtitle={
								incomingCommit ? (
									<span className="inline-flex flex-wrap items-center gap-2">
										<span>{incomingCommit.authorName}</span>
										{date && <span>{date}</span>}
									</span>
								) : undefined
							}
							title={t("diff.conflict.from-repository")}
						/>
					</div>
				)}
			</div>
		</div>
	);
};

export default ConflictFileView;
