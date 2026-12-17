import { createAnimatedIcon } from "lucide-animated-icons/core";
import { centered, edge, pose, snap, springy } from "lucide-animated-icons/helpers";
import { motion } from "motion/react";
import { bareSvg } from "./bareSvg";

const press = pose(
	{ scale: [1, 0.91, 1.05, 1] },
	{ duration: 0.7, times: [0, 0.2, 0.45, 1], ease: ["easeInOut", snap, springy] },
);
const swish = pose(
	{ rotate: [0, 0, -10.8, 7.2, -3.6, 0], y: [0, 0, -20, -20, -20, 0] },
	{ duration: 0.7, times: [0, 0.2, 0.4, 0.55, 0.7, 1], ease: ["easeInOut", snap, "easeInOut", "easeInOut", springy] },
);

export default createAnimatedIcon({
	name: "mermaid",
	svg: { ...bareSvg, viewBox: "0 0 16 16" },
	render: (part) => (
		<motion.g
			{...part(press)}
			style={{
				...centered,
				fillRule: "evenodd",
				clipRule: "evenodd",
				strokeLinejoin: "round",
				strokeMiterlimit: 2,
			}}
		>
			<g transform="translate(1.333 1.333) scale(0.0272)">
				<path
					d="M490.16,84.61C490.16,37.912 452.248,0 405.55,0L84.61,0C37.912,0 0,37.912 0,84.61L0,405.55C0,452.248 37.912,490.16 84.61,490.16L405.55,490.16C452.248,490.16 490.16,452.248 490.16,405.55L490.16,84.61Z"
					style={{ fill: "rgb(255,54,112)" }}
				/>
				<motion.path
					{...part(swish)}
					d="M407.48,111.18C335.587,108.103 269.573,152.338 245.08,220C220.587,152.338 154.573,108.103 82.68,111.18C80.285,168.229 107.577,222.632 154.74,254.82C178.908,271.419 193.35,298.951 193.27,328.27L193.27,379.13L296.9,379.13L296.9,328.27C296.816,298.953 311.255,271.42 335.42,254.82C382.596,222.644 409.892,168.233 407.48,111.18Z"
					style={{ ...edge(0.5, 1), fill: "white", fillRule: "nonzero" }}
				/>
			</g>
		</motion.g>
	),
});
