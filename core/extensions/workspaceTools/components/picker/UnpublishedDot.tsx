import t from "@ext/localization/locale/translate";
import { DropdownIndicator } from "@ui-kit/Dropdown";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";

export const UnpublishedDot = () => (
	<Tooltip>
		<TooltipTrigger asChild>
			<span
				aria-label={t("workspace-tools.unpublished-label")}
				className="relative ml-auto flex size-4 shrink-0 items-center justify-center before:absolute before:-inset-2 before:content-['']"
				data-testid="workspace-tools-unpublished-dot"
				role="img"
			>
				<DropdownIndicator className="bg-status-warning" />
			</span>
		</TooltipTrigger>
		<TooltipContent className="max-w-72">{t("workspace-tools.unpublished")}</TooltipContent>
	</Tooltip>
);
