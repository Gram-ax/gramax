import type { AttachmentsMigrationStats } from "@app/commands/versionControl/lfs/getAttachmentsMigrationStats";
import DiffContent from "@components/Atoms/DiffContent";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import { formatBytes } from "@core-ui/utils/formatBytes";
import type MergeData from "@ext/git/actions/MergeConflictHandler/model/MergeData";
import {
	type AutoLfsEnableOutcome,
	requestEnableAutoLfsAttachments,
} from "@ext/git/actions/Sync/logic/autoLfsAttachmentsRequests";
import PublishFilesDialog, { type PublishFiles } from "@ext/git/core/GitPublish/PublishFilesDialog";
import t from "@ext/localization/locale/translate";
import type { DiffHunk } from "@ext/VersionControl/DiffHandler/model/DiffHunk";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { diffLines } from "diff";
import { type ReactNode, useRef } from "react";

const toLineHunks = ({ before, after }: { before: string; after: string }): DiffHunk[] =>
	diffLines(before, after).map((c) => ({
		value: c.value,
		type: c.added ? FileStatus.new : c.removed ? FileStatus.delete : undefined,
	}));

const patternList = (patterns: string[]): ReactNode =>
	patterns.map((pattern, i) => (
		<span key={pattern}>
			{i > 0 && ", "}
			<code data-component="code">{pattern}</code>
		</span>
	));

const AffectedSummary = ({ stats }: { stats: AttachmentsMigrationStats }) => {
	if (!stats.fileCount) return null;

	const [head, rest] = t("git.lfs-auto-attachments.alert.affected").split("{count}");
	const [middle, tail] = (rest ?? "").split("{size}");

	return (
		<p className="font-medium">
			{head}
			{String(stats.fileCount)}
			{middle}
			{formatBytes(stats.totalSize, 1)}
			{tail}
		</p>
	);
};

const DetailsAttributes = ({ added }: { added: string[] }) => {
	const [lead, tail] = t("git.lfs-auto-attachments.alert.details-lead").split("{file}");

	return (
		<p className="break-words">
			{lead}
			<code data-component="code">.gitattributes</code>
			{tail}
			{t("git.lfs-auto-attachments.alert.details-added")} {patternList(added)}.
		</p>
	);
};

export interface LfsAutoAttachmentsDialogProps {
	apiUrlCreator: ApiUrlCreator;
	/** Exclusions as they stand in the form right now — the migration must see the pending edits. */
	exclude: string[];
	/** What the enable would do, already checked by the caller — reused here rather than re-fetched. */
	stats: AttachmentsMigrationStats;
	/**
	 * `true` only when the command actually saved the setting; `false` on any failure or dismissal.
	 * `patterns` is the mask list `.gitattributes` ends up with, so the form behind this dialog can
	 * replace the copy it read at mount instead of saving a pre-migration one back over it.
	 */
	onSettled: (enabled: boolean, mergeData?: MergeData, patterns?: string[]) => void;
}

const NOTHING_TO_PUBLISH: PublishFiles = { files: [], commitMessage: "" };

const LfsAutoAttachmentsDialog = ({ apiUrlCreator, exclude, stats, onSettled }: LfsAutoAttachmentsDialogProps) => {
	const outcome = useRef<AutoLfsEnableOutcome>({ enabled: false });

	const prepare = async () => {
		outcome.current = await requestEnableAutoLfsAttachments(apiUrlCreator, exclude);
		return outcome.current.publish ?? NOTHING_TO_PUBLISH;
	};

	return (
		<PublishFilesDialog
			apiUrlCreator={apiUrlCreator}
			cancelText={t("git.lfs-auto-attachments.alert.cancel")}
			confirmText={t("git.lfs-auto-attachments.alert.migrate")}
			description={
				<>
					<p>{t("git.lfs-auto-attachments.alert.body")}</p>
					<AffectedSummary stats={stats} />
				</>
			}
			details={
				!!stats.added.length && (
					<>
						<DetailsAttributes added={stats.added} />
						{stats.fileDiff && (
							<section
								aria-label=".gitattributes"
								className="max-h-64 overflow-auto rounded-md border p-2"
							>
								<DiffContent changes={toLineHunks(stats.fileDiff)} isCode showDiff />
							</section>
						)}
					</>
				)
			}
			detailsText={t("git.lfs-auto-attachments.alert.details-trigger")}
			onSettled={() => {
				const { enabled, mergeData, patterns } = outcome.current;
				onSettled(enabled, mergeData, patterns);
			}}
			prepare={prepare}
			runningTitle={t("git.lfs-auto-attachments.alert.migrating")}
			title={t("git.lfs-auto-attachments.alert.title")}
		/>
	);
};

export default LfsAutoAttachmentsDialog;
