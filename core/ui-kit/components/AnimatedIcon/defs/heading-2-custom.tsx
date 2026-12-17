import { createAnimatedIcon } from "lucide-animated-icons/core";
import { centered, pivot, pose, redraw, snap, springy } from "lucide-animated-icons/helpers";
import { motion } from "motion/react";

const bob = pose(
	{ y: [0, -1.8, 0], rotate: [0, -6, 0] },
	{ duration: 0.7, times: [0, 0.28, 1], ease: [snap, springy] },
);
const pop = pose(
	{ y: [0, 2.4, 0], scale: [1, 0.76, 1] },
	{ duration: 0.7, delay: 0.08, times: [0, 0.14, 1], ease: ["easeInOut", springy] },
);

export default createAnimatedIcon({
	name: "heading-2-custom",
	svg: {
		className: undefined,
		stroke: undefined,
		strokeLinecap: undefined,
		strokeLinejoin: undefined,
		strokeWidth: undefined,
	},
	render: (part) => (
		<>
			<motion.g {...part(bob)} style={pivot(2.6, 19)}>
				<path
					d="M2.58337 12H11.9167"
					stroke="currentColor"
					strokeLinecap="round"
					strokeLinejoin="round"
					strokeWidth="2"
				/>
				<path
					d="M2.58337 18.9999V5"
					stroke="currentColor"
					strokeLinecap="round"
					strokeLinejoin="round"
					strokeWidth="2"
				/>
				<path
					d="M11.9167 18.9999V5"
					stroke="currentColor"
					strokeLinecap="round"
					strokeLinejoin="round"
					strokeWidth="2"
				/>
			</motion.g>
			<motion.g {...part(pop)} style={centered}>
				<motion.path
					{...part(redraw(0.1, 0.45))}
					d="M22.4166 19H17.75C17.75 14.3334 22.4166 15.5 22.4166 12C22.4166 10.25 20.0833 9.08339 17.75 10.8334"
					stroke="currentColor"
					strokeLinecap="round"
					strokeLinejoin="round"
					strokeWidth="2"
				/>
			</motion.g>
		</>
	),
});
