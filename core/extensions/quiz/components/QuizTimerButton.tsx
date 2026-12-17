import { GlassToolbarButton, GlassToolbarIcon, GlassToolbarText } from "@ui-kit/GlassToolbar";
import type { QuizTimerBadgeProps } from "./QuizTimerBadge";

export const QuizTimerButton = ({ onClick, time, label, warning }: QuizTimerBadgeProps & { onClick: () => void }) => (
	<GlassToolbarButton
		aria-label={label}
		className={warning ? "text-status-warning" : undefined}
		focusable
		onClick={onClick}
		tooltipText={label}
		type="button"
	>
		<GlassToolbarIcon icon="clock-3" />
		<GlassToolbarText aria-hidden className="text-sm font-medium tabular-nums">
			{time}
		</GlassToolbarText>
	</GlassToolbarButton>
);
