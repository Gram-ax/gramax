import { createAnimatedIcon } from "lucide-animated-icons/core";
import { pivot, pose, snap, springy } from "lucide-animated-icons/helpers";
import { motion } from "motion/react";
import { bareSvg } from "./bareSvg";

export default createAnimatedIcon({
	name: "message-circle-2",
	svg: bareSvg,
	render: (part) => (
		<motion.path
			{...part(
				pose(
					{ scale: [1, 0.91, 1.06, 1, 1], rotate: [0, 0, -4.8, 3.6, 0] },
					{ duration: 0.7, times: [0, 0.15, 0.35, 0.55, 1], ease: ["easeInOut", snap, "easeInOut", springy] },
				),
			)}
			d="M7.9 20C9.80858 20.9791 12.0041 21.2443 14.0909 20.7478C16.1777 20.2514 18.0186 19.0259 19.2818 17.2922C20.545 15.5586 21.1474 13.4308 20.9806 11.2922C20.8137 9.15366 19.8886 7.14502 18.3718 5.62824C16.855 4.11146 14.8464 3.1863 12.7078 3.01946C10.5693 2.85263 8.44147 3.45509 6.70782 4.71829C4.97417 5.98149 3.74869 7.82236 3.25222 9.90916C2.75575 11.996 3.02094 14.1915 4 16.1L2 22L7.9 20Z"
			stroke="currentColor"
			strokeLinecap="round"
			strokeLinejoin="round"
			strokeWidth="1.5"
			style={pivot(2, 22)}
		/>
	),
});
