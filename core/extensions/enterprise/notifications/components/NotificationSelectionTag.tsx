import { useBreakpointAtLeast } from "@core-ui/hooks/useBreakpoint";
import { TagButton, TagClose, TagDivider, TagWrapper } from "@ui-kit/Tag";
import { TextOverflowTooltip, Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";

const NotificationSelectionTag = ({
	label,
	warning,
	disabled,
	onClose,
}: {
	label: string;
	warning?: string;
	disabled?: boolean;
	onClose: () => void;
}) => {
	const size = useBreakpointAtLeast("lg") ? "md" : "lg";
	const status = warning ? "warning" : "default";
	const tag = (
		<fieldset
			aria-label={warning ? `${label}. ${warning}` : label}
			className="pointer-events-auto inline-flex min-w-0 max-w-full"
		>
			<TagWrapper className="min-w-0 max-w-full" size={size}>
				<TagButton
					asChild
					className="min-w-0 !shadow-none"
					position={disabled ? undefined : "left"}
					size={size}
					status={status}
				>
					{warning ? (
						<TooltipTrigger asChild>
							<button type="button">
								<span className="min-w-0 truncate text-ellipsis! text-fade-none">{label}</span>
							</button>
						</TooltipTrigger>
					) : (
						<span>
							<TextOverflowTooltip
								className="block min-w-0 text-ellipsis! text-fade-none"
								tooltipClassName="break-words"
							>
								{label}
							</TextOverflowTooltip>
						</span>
					)}
				</TagButton>
				{!disabled && (
					<>
						<TagDivider status={status} />
						<TagClose
							className="shrink-0 !shadow-none"
							onClick={onClose}
							size={size}
							status={status}
							type="button"
						/>
					</>
				)}
			</TagWrapper>
		</fieldset>
	);
	return warning ? (
		<Tooltip showOnTouch>
			{tag}
			<TooltipContent>{warning}</TooltipContent>
		</Tooltip>
	) : (
		tag
	);
};

export default NotificationSelectionTag;
