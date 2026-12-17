import { createAnimatedIcon } from "lucide-animated-icons/core";
import { pose, snap, springy } from "lucide-animated-icons/helpers";
import { motion } from "motion/react";

const apart = (x: number) =>
	pose({ x: [0, x, x, 0] }, { duration: 0.65, times: [0, 0.3, 0.55, 1], ease: [snap, "easeInOut", springy] });
const push = (x: number) =>
	pose({ x: [0, 0, x, 0] }, { duration: 0.65, times: [0, 0.3, 0.55, 1], ease: [snap, "easeInOut", springy] });

export default createAnimatedIcon({
	name: "split-cells",
	svg: { className: undefined, height: "1em", width: "1em" },
	render: (part) => (
		<>
			<motion.g {...part(apart(-2))}>
				<rect height="18" rx="2" width="7" x="2" y="3" />
				<motion.path {...part(push(-1.5))} d="M10 12H5m2.5-2.5L5 12l2.5 2.5" />
			</motion.g>
			<motion.g {...part(apart(2))}>
				<rect height="18" rx="2" width="7" x="15" y="3" />
				<motion.path {...part(push(1.5))} d="M14 12h5m-2.5-2.5L19 12l-2.5 2.5" />
			</motion.g>
		</>
	),
});
