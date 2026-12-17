import { LfsPointerError, type ResourceError } from "@core-ui/ContextServices/ResourceService/errors";
import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { BlockFrame } from "@ext/markdown/core/element/BlockFrame";
import { Icon } from "@ui-kit/Icon";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";

export interface InlineImageErrorProps {
	width: string;
	height: string;
	resourceError?: ResourceError;
}

const getErrorData = (resourceError: ResourceError) => {
	if (resourceError instanceof LfsPointerError) {
		return {
			icon: "cloud-alert",
			tooltip: t("git.lfs.file-is-pointer"),
			accentClassName: "text-status-info",
			containerClassName: "border-status-info-secondary-border bg-status-info-bg",
		};
	}

	return {
		icon: "image-off",
		tooltip: t("alert.image.unavailable"),
		accentClassName: "text-secondary-fg",
		containerClassName: "border-status-error-secondary-border bg-status-error-bg",
	};
};

const InlineImageError = ({ width, height, resourceError }: InlineImageErrorProps) => {
	const { icon, tooltip, accentClassName, containerClassName } = getErrorData(resourceError);

	return (
		<Tooltip>
			<TooltipTrigger>
				<BlockFrame asChild>
					<div
						className={cn(
							"flex cursor-default items-center justify-center rounded-[var(--radius-small)] border",
							containerClassName,
						)}
						style={{ width, height }}
					>
						<Icon className={cn("[stroke-width:1.25]", accentClassName)} icon={icon} size="lg" />
					</div>
				</BlockFrame>
			</TooltipTrigger>
			<TooltipContent>{tooltip}</TooltipContent>
		</Tooltip>
	);
};

export default InlineImageError;
