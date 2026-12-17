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
	name: "heading-3-custom",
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
					d="M2.72949 11.9867H11.9253"
					stroke="currentColor"
					strokeLinecap="round"
					strokeLinejoin="round"
					strokeWidth="2"
				/>
				<path
					d="M2.72949 18.8836V5.08984"
					stroke="currentColor"
					strokeLinecap="round"
					strokeLinejoin="round"
					strokeWidth="2"
				/>
				<path
					d="M11.9253 18.8836V5.08984"
					stroke="currentColor"
					strokeLinecap="round"
					strokeLinejoin="round"
					strokeWidth="2"
				/>
			</motion.g>
			<motion.g {...part(pop)} style={centered}>
				<motion.path
					{...part(redraw(0.1, 0.45))}
					d="M18.2475 10.2624C20.2016 9.11295 22.2706 10.2624 22.2706 11.9866C22.2706 12.5964 22.0284 13.1811 21.5973 13.6123C21.1661 14.0434 20.5814 14.2856 19.9717 14.2856C20.5814 14.2856 21.1661 14.5279 21.5973 14.959C22.0284 15.3902 22.2706 15.9749 22.2706 16.5846C22.2706 18.6537 19.9717 20.0331 17.6727 18.3088"
					stroke="currentColor"
					strokeLinecap="round"
					strokeLinejoin="round"
					strokeWidth="2"
				/>
			</motion.g>
		</>
	),
});
