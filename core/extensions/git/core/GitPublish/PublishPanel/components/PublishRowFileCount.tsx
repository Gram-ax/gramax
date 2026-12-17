import { useDiffExtendedMode } from "@ext/git/core/Diff/components/store/DiffExtendedModeStore";
import { countRowFiles } from "@ext/git/core/Diff/logic/utils/visibleDiffEntries";
import type { DiffFlattenTreeAnyItem } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import t from "@ext/localization/locale/translate";
import { Counter } from "@ui-kit/Counter";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";

/** The files a row publishes, counted where the simple mode hides them, so the rows add up to the toolbar's number. */
export const PublishRowFileCount = ({ entry }: { entry: DiffFlattenTreeAnyItem }) => {
	const extendedMode = useDiffExtendedMode();
	const count = countRowFiles(entry);
	if (extendedMode || count < 2) return null;

	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<Counter size="sm" variant="text">
					{count}
				</Counter>
			</TooltipTrigger>
			<TooltipContent>{t("git.publish.row-file-count")}</TooltipContent>
		</Tooltip>
	);
};
