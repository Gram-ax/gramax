import Button, { type ButtonProps, TextKeys, TextSize } from "@components/Atoms/Button/Button";
import { ButtonStyle } from "@components/Atoms/Button/ButtonStyle";
import SpinnerLoader from "@components/Atoms/SpinnerLoader";
import Tooltip from "@components/Atoms/Tooltip";
import { cn } from "@core-ui/utils/cn";
import { Icon, type IconCode } from "@ui-kit/Icon";
import { type CSSProperties, forwardRef, type MutableRefObject, type ReactNode } from "react";
import type { Placement } from "tippy.js";

export interface ButtonLinkProps extends Omit<ButtonProps, "children"> {
	iconCode?: string;
	text?: ReactNode;
	fullWidth?: boolean;
	iconFw?: boolean;
	iconIsLoading?: boolean;
	rightActions?: ReactNode[];
	iconContent?: ReactNode;
	iconPlace?: Placement;
	unionFontSize?: boolean;
	dataQa?: string;
	iconStyle?: CSSProperties;
}

const ButtonLink = forwardRef((props: ButtonLinkProps, ref?: MutableRefObject<HTMLDivElement>) => {
	const {
		textSize = TextSize.XS,
		iconCode,
		fullWidth = false,
		onClick,
		iconFw = true,
		iconIsLoading,
		text,
		rightActions,
		className,
		unionFontSize,
		iconContent,
		iconPlace,
		disabled,
		dataQa,
		iconStyle,
		onMouseEnter,
		onMouseLeave,
		...otherProps
	} = props;

	return (
		<div
			className={cn("buttonLink w-fit", fullWidth && "fullWidth w-full [&>div]:w-full", className)}
			data-qa={dataQa}
			onClick={disabled ? null : onClick}
			onMouseEnter={onMouseEnter}
			onMouseLeave={onMouseLeave}
			ref={ref}
		>
			<Button
				buttonStyle={ButtonStyle.transparent}
				disabled={disabled}
				fullWidth={fullWidth}
				textSize={textSize}
				{...otherProps}
			>
				{iconCode && (
					<span
						className="em-icon inline-flex"
						style={{ fontSize: unionFontSize ? `${TextKeys[textSize]}rem` : undefined, ...iconStyle }}
					>
						{iconIsLoading ? (
							<SpinnerLoader height={16} lineWidth={1.5} width={16} />
						) : iconContent ? (
							<Tooltip content={iconContent} place={iconPlace}>
								<span className="inline-flex">
									<Icon
										className={iconFw ? "w-[1.25em]" : undefined}
										icon={iconCode as IconCode}
										size="em"
									/>
								</span>
							</Tooltip>
						) : (
							<Icon className={iconFw ? "w-[1.25em]" : undefined} icon={iconCode as IconCode} size="em" />
						)}
					</span>
				)}
				{text && (
					<span style={{ fontSize: unionFontSize ? `${TextKeys[textSize]}rem` : undefined }}>{text}</span>
				)}
				{rightActions && (
					<div className="right-actions flex flex-1 justify-end pl-[var(--distance-i-span)]">
						{rightActions}
					</div>
				)}
			</Button>
		</div>
	);
});

export default ButtonLink;
