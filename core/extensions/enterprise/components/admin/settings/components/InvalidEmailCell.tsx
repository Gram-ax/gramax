import validateEmail from "@core/utils/validateEmail";
import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { Icon } from "@ui-kit/Icon";
import { TextOverflowTooltip, Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@ui-kit/Tooltip";

type InvalidEmailCellProps = {
	value: string;
	maxWidthClassName?: string;
};

export const InvalidEmailCell = ({ value, maxWidthClassName = "max-w-[260px]" }: InvalidEmailCellProps) => {
	const trimmed = value.trim();
	const hasEdgeWhitespace = trimmed.length !== value.length;
	const isValidEmail = !!validateEmail(trimmed);
	const isInvalid = hasEdgeWhitespace || !isValidEmail;
	const errorText = hasEdgeWhitespace
		? t("enterprise-guest.validationErrors.edgeWhitespace")
		: t("enterprise-guest.validationErrors.emailInvalidFormat");
	const emailClassName = cn("min-w-0", maxWidthClassName);

	if (!isInvalid) {
		return <TextOverflowTooltip className={emailClassName}>{value}</TextOverflowTooltip>;
	}

	return (
		<TooltipProvider>
			<Tooltip>
				<TooltipTrigger asChild>
					<span className="inline-flex min-w-0 items-center gap-2 text-destructive">
						<TextOverflowTooltip className={emailClassName}>{value}</TextOverflowTooltip>
						<Icon className="shrink-0 h-4 w-4" icon="alert-triangle" />
					</span>
				</TooltipTrigger>
				<TooltipContent className="font-sans font-normal">{errorText}</TooltipContent>
			</Tooltip>
		</TooltipProvider>
	);
};
