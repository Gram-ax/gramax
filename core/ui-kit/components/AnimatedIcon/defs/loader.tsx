import { createAnimatedIcon } from "lucide-animated-icons/core";
import { pivot, pose } from "lucide-animated-icons/helpers";
import { motion } from "motion/react";

const orbit = pose({ rotate: 360, pathLength: [1, 0.55, 1] }, { duration: 0.8, reset: true });

export default createAnimatedIcon({
	name: "loader",
	render: (part) => <motion.path {...part(orbit)} d="M21 12a9 9 0 1 1-6.219-8.56" style={pivot(12, 12)} />,
});
