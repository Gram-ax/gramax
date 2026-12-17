import { createAnimatedIcon } from "lucide-animated-icons/core";
import { centered, pose, redraw, snap, springy } from "lucide-animated-icons/helpers";
import { motion } from "motion/react";
import { bareSvg } from "./bareSvg";

const start = pose(
	{ scale: [1, 0.73, 1.15, 1] },
	{ duration: 0.7, times: [0, 0.2, 0.45, 1], ease: ["easeInOut", snap, springy] },
);
const task = pose(
	{ scale: [1, 1, 1.12, 1], rotate: [0, 0, -4.8, 0] },
	{ duration: 0.7, times: [0, 0.45, 0.65, 1], ease: ["easeInOut", snap, springy] },
);

export default createAnimatedIcon({
	name: "bpmn",
	svg: { ...bareSvg, viewBox: "0 0 16 16" },
	render: (part) => (
		<>
			<rect fill="#4F46C8" height="13.333" rx="2.5" width="13.333" x="1.333" y="1.333" />
			<motion.circle
				{...part(start)}
				cx="5.167"
				cy="5.167"
				r="1.667"
				stroke="white"
				strokeWidth="1"
				style={centered}
			/>
			<motion.path
				{...part(redraw(0.15, 0.3))}
				d="M5.167 6.833V10.167H7"
				stroke="white"
				strokeLinejoin="round"
				strokeWidth="1"
			/>
			<motion.rect
				{...part(task)}
				height="4"
				rx="1"
				stroke="white"
				strokeWidth="1"
				style={centered}
				width="5.333"
				x="7"
				y="8.167"
			/>
		</>
	),
});
