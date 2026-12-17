import articleConflictLines from "@ext/git/core/Diff/logic/articleConflictLines";
import { articlePanelStops } from "@ext/git/core/Diff/logic/changeStops";
import useConflictDiffLines from "@ext/git/core/Diff/logic/hooks/useConflictDiffLines";
import withIncomingCommit from "@ext/git/core/Diff/logic/incomingCommitSide";
import { useLiveDiffSession } from "@ext/git/core/Diff/logic/live/liveDiffStore";
import { useArticleConflict } from "@ext/git/core/GitConflict/components/articleConflictContext";
import { getGitConflictRegions } from "@ext/markdown/elements/gitConflict/edit/logic/gitConflictDocument";
import type { Editor } from "@tiptap/react";
import { useEffect, useMemo, useState } from "react";

const useGitConflictDiff = (editor: Editor | null) => {
	const liveSession = useLiveDiffSession();
	const { data } = useArticleConflict();
	const [documentRevision, setDocumentRevision] = useState(0);

	useEffect(() => {
		if (!editor || editor.isDestroyed) return;
		const update = ({
			transaction,
		}: {
			transaction: { docChanged: boolean; getMeta: (key: string) => unknown };
		}) => {
			if (!transaction.docChanged && !transaction.getMeta("article-document-replaced")) return;
			setDocumentRevision((revision) => revision + 1);
		};
		editor.on("transaction", update);
		return () => {
			editor.off("transaction", update);
		};
	}, [editor]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: editor document updates are represented by documentRevision.
	const conflicts = useMemo(
		() =>
			!editor || editor.isDestroyed
				? []
				: withIncomingCommit(
						getGitConflictRegions(editor.state.doc),
						data?.incomingCommit ?? null,
						data?.incomingSource ?? null,
					),
		[data, editor, documentRevision],
	);

	// biome-ignore lint/correctness/useExhaustiveDependencies: the lines move with the document, like every other line.
	const articleLines = useMemo(
		() => (!editor || editor.isDestroyed ? [] : articleConflictLines(editor.state.doc, data ?? null)),
		[data, editor, documentRevision],
	);

	const panelStops = useMemo(() => articlePanelStops(data ?? null), [data]);

	const ownsDiffLines =
		liveSession?.status !== "on" && conflicts.length + articleLines.length + panelStops.length > 0;
	useConflictDiffLines(editor, conflicts, ownsDiffLines, articleLines, panelStops);
};

export default useGitConflictDiff;
