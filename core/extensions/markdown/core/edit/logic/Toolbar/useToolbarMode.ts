import { useDiffMode } from "@ext/git/core/Diff/logic/hooks/useDiffMode";

export const useToolbarMode = () => {
	const { isWysiwyg } = useDiffMode();

	return isWysiwyg;
};
