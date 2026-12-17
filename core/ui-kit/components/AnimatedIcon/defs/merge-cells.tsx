import { createAnimatedIcon } from "lucide-animated-icons/core";
import { pose, snap, springy } from "lucide-animated-icons/helpers";
import { motion } from "motion/react";

export default createAnimatedIcon({
	name: "merge-cells",
	svg: { className: undefined, height: "1em", width: "1em" },
	render: (part) => (
		<>
			<motion.g
				{...part(
					pose(
						{ x: [0, 1.5, 1.5, 0] },
						{ duration: 0.65, times: [0, 0.3, 0.55, 1], ease: [snap, "easeInOut", springy] },
					),
				)}
			>
				<rect height="18" rx="2" width="7" x="2" y="3" />
				<motion.path
					{...part(
						pose(
							{ x: [0, 0, 0.6, 0] },
							{ duration: 0.65, times: [0, 0.3, 0.55, 1], ease: [snap, "easeInOut", springy] },
						),
					)}
					d="M5 12h5m-2.5-2.5L10 12l-2.5 2.5"
				/>
			</motion.g>
			<motion.g
				{...part(
					pose(
						{ x: [0, -1.5, -1.5, 0] },
						{ duration: 0.65, times: [0, 0.3, 0.55, 1], ease: [snap, "easeInOut", springy] },
					),
				)}
			>
				<rect height="18" rx="2" width="7" x="15" y="3" />
				<motion.path
					{...part(
						pose(
							{ x: [0, 0, -0.6, 0] },
							{ duration: 0.65, times: [0, 0.3, 0.55, 1], ease: [snap, "easeInOut", springy] },
						),
					)}
					d="M19 12h-5m2.5-2.5L14 12l2.5 2.5"
				/>
			</motion.g>
		</>
	),
});
