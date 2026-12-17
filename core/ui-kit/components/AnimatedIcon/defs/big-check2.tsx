import { createAnimatedIcon } from "lucide-animated-icons/core";
import { centered, pose, redraw, snap, springy } from "lucide-animated-icons/helpers";
import { motion } from "motion/react";
import { bareSvg } from "./bareSvg";

export default createAnimatedIcon({
	name: "big-check2",
	svg: bareSvg,
	render: (part) => (
		<>
			<motion.path
				{...part(redraw(0.1, 0.4))}
				d="M7.5 12.5L10.5 16L16 7.5"
				stroke="currentColor"
				strokeLinecap="round"
				strokeLinejoin="round"
				strokeWidth="2"
			/>
			<motion.path
				{...part(
					pose(
						{ scale: [1, 0.91, 1.06, 1] },
						{ times: [0, 0.15, 0.4, 1], duration: 0.65, ease: ["easeInOut", snap, springy] },
					),
				)}
				d="M22 12C22 17.5229 17.5229 22 12 22C6.47715 22 2 17.5229 2 12C2 6.47715 6.47715 2 12 2C17.5229 2 22 6.47715 22 12Z"
				stroke="currentColor"
				strokeLinecap="round"
				strokeLinejoin="round"
				strokeWidth="2"
				style={centered}
			/>
		</>
	),
});
