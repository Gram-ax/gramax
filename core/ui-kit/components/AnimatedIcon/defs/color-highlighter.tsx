import { createAnimatedIcon } from "lucide-animated-icons/core";
import { pose, snap, springy } from "lucide-animated-icons/helpers";
import { motion } from "motion/react";

export default createAnimatedIcon({
	name: "color-highlighter",
	svg: {
		className: undefined,
		height: "1em",
		width: "1em",
		stroke: undefined,
		strokeLinecap: undefined,
		strokeLinejoin: undefined,
		strokeWidth: undefined,
	},
	render: (part) => (
		<motion.g
			{...part(
				pose(
					{ rotate: [0, -7.2, 2.4, -2.4, 0], x: [0, 0, 1.8, -0.6, 0] },
					{ duration: 0.7, times: [0, 0.2, 0.45, 0.65, 1], ease: [snap, "easeInOut", "easeInOut", springy] },
				),
			)}
			style={{ originX: 0, originY: 1, transformBox: "fill-box" }}
		>
			<path
				className="fill-current"
				d="M8.29322 9.2089L2.24738 15.9496C2.08976 16.1254 2.00241 16.353 2.00204 16.5891L1.99663 20.0453C1.99579 20.5764 2.42626 21.0072 2.95731 21.0068L12.0172 21.0003C12.2881 21.0001 12.5463 20.8855 12.7282 20.6847L15.7032 17.3989"
				fill="none"
			/>
			<path
				d="M8.29322 9.2089L2.24738 15.9496C2.08976 16.1254 2.00241 16.353 2.00204 16.5891L1.99663 20.0453C1.99579 20.5764 2.42626 21.0072 2.95731 21.0068L12.0172 21.0003C12.2881 21.0001 12.5463 20.8855 12.7282 20.6847L15.7032 17.3989"
				stroke="currentColor"
				strokeLinecap="round"
				strokeLinejoin="round"
				strokeWidth="2"
			/>
			<path
				d="M23 12L18.4001 17.1579C18.0262 17.572 17.5236 17.804 17.0001 17.804C16.4766 17.804 15.9739 17.572 15.6001 17.1579L8.40008 9.28192C8.03363 8.85946 7.82837 8.29148 7.82837 7.69992C7.82837 7.10836 8.03363 6.54038 8.40008 6.11792L13 1"
				stroke="currentColor"
				strokeLinecap="round"
				strokeLinejoin="round"
				strokeWidth="2"
			/>
		</motion.g>
	),
});
