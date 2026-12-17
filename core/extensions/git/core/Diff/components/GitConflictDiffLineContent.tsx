import { ConflictInfo } from "@ext/git/core/Diff/components/ConflictPanel/ConflictInfo";
import {
	ConflictPanelHeader,
	type ConflictVersion,
} from "@ext/git/core/Diff/components/ConflictPanel/ConflictPanelHeader";
import { GitConflictSidePreview } from "@ext/git/core/Diff/components/GitConflictSidePreview";
import { canKeepBoth, conflictKind } from "@ext/git/core/Diff/logic/conflictKind";
import type { ArticleDeletionKind } from "@ext/git/core/Diff/logic/deletionConflictLine";
import { useDiffStyles } from "@ext/git/core/Diff/logic/hooks/useDiffStyles";
import t from "@ext/localization/locale/translate";
import type {
	GitConflictResolution,
	GitConflictSideData,
} from "@ext/markdown/elements/gitConflict/edit/logic/gitConflictDocument";
import { getIncomingConflictAuthor } from "@ext/markdown/elements/gitConflict/edit/logic/gitConflictDocument";
import type { JSONContent } from "@tiptap/core";
import { useMemo } from "react";

interface GitConflictDiffLineContentProps {
	mine: GitConflictSideData;
	incoming: GitConflictSideData;
	base?: GitConflictSideData | null;
	/** The article property this conflict is, when it is not a block of the body. */
	property?: string;
	/** The other side deleted the article: the answer is keep or delete, and nothing combines. */
	deletion?: ArticleDeletionKind;
	placement?: { folder: boolean; count: number };
	/** The side already taken, so reopening the panel says what was decided and lets it be changed. */
	resolution?: GitConflictResolution | null;
	onResolve: (resolution: GitConflictResolution) => void;
}

const useConflictVersions = (
	incoming: GitConflictSideData,
	keepBoth: boolean,
): ConflictVersion<GitConflictResolution>[] =>
	useMemo(
		() => [
			{ label: t("diff.conflict.panel.mine"), tone: "mine", value: "mine" },
			{
				date: incoming.date,
				label: getIncomingConflictAuthor(incoming, t("diff.conflict.panel.other-version")),
				tone: "incoming",
				value: "incoming",
			},
			...(keepBoth
				? [{ label: t("diff.conflict.panel.both"), tone: "both" as const, value: "mine-incoming" as const }]
				: []),
		],
		[incoming, keepBoth],
	);

const GitConflictDiffLineContent = ({
	base = null,
	deletion,
	incoming,
	mine,
	onResolve,
	placement,
	property,
	resolution,
}: GitConflictDiffLineContentProps) => {
	useDiffStyles();
	const kind = conflictKind({ conflict: { base, incoming, mine }, deletion, placement, property });
	const versions = useConflictVersions(incoming, canKeepBoth(kind));
	const mineDocument = useMemo<JSONContent>(() => ({ content: mine.content, type: "doc" }), [mine.content]);
	// Against the article as it stands, not against the common ancestor: what the reader decides is
	// whether to let the incoming side replace what is in front of them.
	const comparable = !deletion && !mine.absent && !incoming.absent;

	return (
		<div className="flex max-h-[min(48em,var(--radix-popover-content-available-height))] w-full flex-col overflow-hidden">
			<ConflictPanelHeader
				chosen={resolution === "incoming-mine" ? "mine-incoming" : (resolution ?? null)}
				info={
					<ConflictInfo
						here={t(`diff.conflict.panel.kind.${kind}.detail`, { count: placement?.count ?? 0 })}
						hereLabel={t("diff.conflict.panel.here")}
						howLabel={t("diff.conflict.panel.how")}
						onlyIncoming={t("diff.conflict.panel.how-incoming")}
						onlyMine={t("diff.conflict.panel.how-mine")}
						pending={t("diff.conflict.panel.how-default")}
						why={t("diff.conflict.panel.how-why")}
					/>
				}
				infoLabel={t("diff.conflict.panel.info")}
				onChoose={onResolve}
				title={t("diff.conflict.panel.title", { summary: t(`diff.conflict.panel.kind.${kind}.summary`) })}
				versions={versions}
				versionsLabel={t("diff.conflict.panel.versions")}
			/>
			<section className="article min-h-0 flex-1 overflow-auto border-t border-secondary-border p-2">
				<GitConflictSidePreview
					baseline={comparable ? mineDocument : undefined}
					collapseDeleted={false}
					mode="unified"
					side={incoming.absent ? mine : incoming}
					wholeArticle={!!deletion}
				/>
			</section>
		</div>
	);
};

export default GitConflictDiffLineContent;
