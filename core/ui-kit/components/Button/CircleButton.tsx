import { Icon, type IconCode } from "@ui-kit/Icon";
import { type ButtonHTMLAttributes, forwardRef, type MouseEvent } from "react";
import { tv } from "tailwind-variants";

export const SETTLE_TRANSITION = "duration-[400ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none";

const circleButtonStyles = tv({
	slots: {
		button: [
			"relative grid size-14 shrink-0 place-items-center rounded-full",
			"border border-secondary-border bg-primary-bg text-primary-fg shadow-md",
			"focus-visible:shadow-focus focus-visible:outline-none",
		],
		icon: ["transition-[transform,opacity]", SETTLE_TRANSITION],
		ring: ["pointer-events-none absolute -inset-px transition-opacity", SETTLE_TRANSITION],
	},
	variants: {
		busy: {
			false: { ring: "opacity-0" },
			true: { button: "cursor-default", icon: "scale-50 opacity-0", ring: "opacity-100" },
		},
	},
});

export interface CircleButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "disabled"> {
	icon: IconCode;
	iconClassName?: string;
	busy?: boolean;
}

export const CircleButton = forwardRef<HTMLButtonElement, CircleButtonProps>((props, ref) => {
	const { icon, iconClassName, busy = false, className, onClick, ...otherProps } = props;
	const styles = circleButtonStyles({ busy });
	const click = (event: MouseEvent<HTMLButtonElement>) => {
		if (!busy) onClick?.(event);
	};

	return (
		<button
			{...otherProps}
			aria-busy={busy || undefined}
			aria-disabled={busy || undefined}
			className={styles.button({ className })}
			onClick={click}
			ref={ref}
			type="button"
		>
			<Icon className={styles.icon({ className: iconClassName })} icon={icon} size="lg" />
			<span aria-hidden className={styles.ring()}>
				<svg className="size-full animate-spin motion-reduce:animate-none" viewBox="0 0 58 58">
					<circle
						cx="29"
						cy="29"
						fill="none"
						r="27.5"
						stroke="currentColor"
						strokeDasharray="44 130"
						strokeLinecap="round"
						strokeWidth="3"
					/>
				</svg>
			</span>
		</button>
	);
});
