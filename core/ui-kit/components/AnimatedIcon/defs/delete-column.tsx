import { createAnimatedIcon } from "lucide-animated-icons/core";
import { centered, pose, redraw, snap, springy } from "lucide-animated-icons/helpers";
import { motion } from "motion/react";

export default createAnimatedIcon({
	name: "delete-column",
	svg: { className: undefined, height: "1em", width: "1em" },
	render: (part) => (
		<>
			<motion.g
				{...part(
					pose(
						{ scaleX: [1, 1, 0.76, 1] },
						{ duration: 0.7, times: [0, 0.5, 0.7, 1], ease: ["easeInOut", snap, springy] },
					),
				)}
				style={centered}
			>
				<rect height="18" rx="2" width="10" x="7" y="3" />
			</motion.g>
			<motion.path {...part(redraw(0.15, 0.4))} d="M3 3l18 18" />
		</>
	),
});
