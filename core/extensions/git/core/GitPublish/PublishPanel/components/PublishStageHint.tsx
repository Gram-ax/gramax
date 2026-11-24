import {
	type PublishProgressDescription,
	publishStageTooltip,
} from "@ext/git/core/GitPublish/logic/describePublishProgress";
import t from "@ext/localization/locale/translate";
import { IconButton } from "@ui-kit/Button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";

// Wider than a tooltip is by default: what a stage has counted is one sentence, kept on one line where the window allows.
const STAGE_TOOLTIP_STYLE = { maxWidth: "min(30rem, var(--radix-tooltip-content-available-width))" };

export const PublishStageHint = ({ progress }: { progress: PublishProgressDescription }) => (
	<Tooltip showOnTouch>
		<TooltipTrigger asChild>
			<IconButton
				aria-label={t("git.publish.progress.current-stage")}
				className="h-auto shrink-0 p-0"
				icon="circle-help"
				size="sm"
				type="button"
				variant="text"
			/>
		</TooltipTrigger>
		<TooltipContent side="right" style={STAGE_TOOLTIP_STYLE}>
			<span className="whitespace-pre-line">{publishStageTooltip(progress)}</span>
		</TooltipContent>
	</Tooltip>
);
