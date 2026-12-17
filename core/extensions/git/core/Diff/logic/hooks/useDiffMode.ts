import { useRouter } from "@core/Api/useRouter";
import { useIsRevision } from "@ext/git/actions/Revisions/logic/hooks/useIsRevision";
import { useStoredMarkdownMode } from "@ext/git/core/Diff/components/store/DiffPreferenceStore";
import { useIsDiffView } from "@ext/git/core/Diff/logic/hooks/useIsDiffView";

export const useDiffMode = () => {
	const router = useRouter();
	const isRevision = useIsRevision();
	const isDiff = useIsDiffView();
	const storedMarkdown = useStoredMarkdownMode();
	const isMarkdown = isRevision
		? router.query?.mode === "markdown"
		: router.query?.mode === "markdown" || storedMarkdown;

	return { isDiff, isMarkdown, isWysiwyg: !isMarkdown };
};
