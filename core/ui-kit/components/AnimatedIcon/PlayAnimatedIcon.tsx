import { AnimatedIconTriggerContext, createAnimatedIconHub } from "lucide-animated-icons/core";
import { type ReactNode, useEffect, useState } from "react";

export interface PlayAnimatedIconProps {
	play: boolean;
	delay?: number;
	children: ReactNode;
}

export const PlayAnimatedIcon = ({ play, delay = 0, children }: PlayAnimatedIconProps) => {
	const [hub] = useState(createAnimatedIconHub);

	useEffect(() => {
		if (!play) {
			hub.emit("rest");
			return;
		}
		const timer = setTimeout(() => hub.emit("active"), delay);
		return () => clearTimeout(timer);
	}, [play, delay, hub]);

	return <AnimatedIconTriggerContext.Provider value={hub}>{children}</AnimatedIconTriggerContext.Provider>;
};
