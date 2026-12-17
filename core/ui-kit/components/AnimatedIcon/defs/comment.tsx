import { createAnimatedIcon } from "lucide-animated-icons/core";
import { pivot, pose, snap, springy } from "lucide-animated-icons/helpers";
import { motion } from "motion/react";
import { bareSvg } from "./bareSvg";

export default createAnimatedIcon({
	name: "comment",
	svg: bareSvg,
	render: (part) => (
		<motion.path
			{...part(
				pose(
					{ scale: [1, 0.91, 1.06, 1, 1], rotate: [0, 0, -4.8, 3.6, 0] },
					{ duration: 0.7, times: [0, 0.15, 0.35, 0.55, 1], ease: ["easeInOut", snap, "easeInOut", springy] },
				),
			)}
			d="M13.0001 22C18.5229 22 23.0001 17.5228 23.0001 12C23.0001 6.47715 18.5229 2 13.0001 2C7.47721 2 3.00006 6.47715 3.00006 12L3 22H13.0001Z"
			stroke="currentColor"
			strokeLinecap="round"
			strokeLinejoin="round"
			strokeWidth="2"
			style={pivot(3, 22)}
		/>
	),
});
