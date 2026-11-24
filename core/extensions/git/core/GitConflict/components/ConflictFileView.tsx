import type { ConflictFileSide } from "@app/commands/versionControl/mergeConflict/getFileConflict";
import DiffFileInput from "@components/Atoms/FileInput/DiffFileInput/DiffFileInput";
import { cn } from "@core-ui/utils/cn";
import { formatBytes } from "@core-ui/utils/formatBytes";
import type { IncomingCommit } from "@ext/git/core/GitConflict/model/ArticleConflict";
import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";

export type ConflictFileSideChoice = "mine" | "incoming";

interface ConflictFileViewProps {
	path: string;
	mine: ConflictFileSide | null;
	incoming: ConflictFileSide | null;
	incomingCommit: IncomingCommit | null;
	date?: string | null;
	onResolve: (side: ConflictFileSideChoice) => void;
}

const SideCard = ({
	action,
	onResolve,
	side,
	subtitle,
	title,
}: {
	action: string;
	onResolve: () => void;
	side: ConflictFileSide | null;
	subtitle?: string | null;
	title: string;
}) => (
	<div className="flex min-w-0 flex-1 flex-col gap-2 rounded-lg border border-solid border-secondary-border p-3">
		<div className="flex flex-col">
			<span className="font-medium">{title}</span>
			{subtitle && <span className="text-[0.875em] text-secondary-fg">{subtitle}</span>}
		</div>
		{side ? (
			<dl className="m-0 flex flex-col gap-1 text-[0.875em]">
				<div className="flex justify-between gap-2">
					<dt className="text-secondary-fg">{t("diff.conflict.file-size")}</dt>
					<dd className="m-0">{formatBytes(side.size)}</dd>
				</div>
				<div className="flex justify-between gap-2">
					<dt className="text-secondary-fg">{t("diff.conflict.file-hash")}</dt>
					<dd className="m-0 font-mono">{side.oid.slice(0, 7)}</dd>
				</div>
			</dl>
		) : (
			<span className="text-[0.875em] text-secondary-fg">{t("diff.conflict.file-absent")}</span>
		)}
		<Button className="mt-auto" onClick={onResolve} variant="outline">
			{action}
		</Button>
	</div>
);

export const ConflictFileView = ({ date, incoming, incomingCommit, mine, onResolve, path }: ConflictFileViewProps) => {
	// Text has a diff to show, and the choice belongs under it; bytes have only their size and hash.
	const sideBySide = typeof mine?.content === "string" || typeof incoming?.content === "string";

	return (
		<div
			className={cn(
				"flex w-full flex-col gap-4 p-4",
				sideBySide ? "h-full" : "min-h-full items-center justify-center",
			)}
		>
			<div className="flex flex-col">
				<h1 className="m-0 text-xl">
					<TextOverflowTooltip>{path}</TextOverflowTooltip>
				</h1>
				{sideBySide && incomingCommit && (
					<span className="text-[0.875em] text-secondary-fg">
						{`${t("diff.conflict.yours")} → ${t("diff.conflict.from-repository")} · ${incomingCommit.authorName}${date ? ` · ${date}` : ""}`}
					</span>
				)}
			</div>
			{sideBySide && (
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
			)}
			{sideBySide ? (
				// The diff above already says what the two versions are; all that is left is the choice.
				<div className="flex flex-wrap justify-center gap-2 self-center">
					<Button onClick={() => onResolve("mine")} variant="outline">
						{t("diff.conflict.take-mine")}
					</Button>
					<Button onClick={() => onResolve("incoming")} variant="outline">
						{t("diff.conflict.take-from-repository")}
					</Button>
				</div>
			) : (
				<div className="flex w-full max-w-[42em] flex-wrap justify-center gap-3 self-center">
					<SideCard
						action={t("diff.conflict.take-mine")}
						onResolve={() => onResolve("mine")}
						side={mine}
						title={t("diff.conflict.yours")}
					/>
					<SideCard
						action={t("diff.conflict.take-from-repository")}
						onResolve={() => onResolve("incoming")}
						side={incoming}
						subtitle={
							incomingCommit ? `${incomingCommit.authorName}${date ? ` · ${date}` : ""}` : undefined
						}
						title={t("diff.conflict.from-repository")}
					/>
				</div>
			)}
		</div>
	);
};

export default ConflictFileView;
