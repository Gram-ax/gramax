import { ConflictFileView } from "@ext/git/core/GitConflict/components/ConflictFileView";
import type { Meta, StoryObj } from "@storybook/react-vite";

const svgData = (svg: string) => `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;

const mineImage = svgData(
	'<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180"><rect width="320" height="180" rx="12" fill="#f4f4f5"/><rect x="24" y="28" width="110" height="18" rx="4" fill="#18181b"/><rect x="24" y="60" width="145" height="10" rx="3" fill="#71717a"/><rect x="24" y="80" width="120" height="10" rx="3" fill="#a1a1aa"/><rect x="24" y="114" width="84" height="32" rx="6" fill="#d4d4d8"/><rect x="196" y="28" width="100" height="124" rx="10" fill="#ffffff" stroke="#d4d4d8" stroke-width="2"/><circle cx="246" cy="90" r="24" fill="#a1a1aa"/></svg>',
);

const incomingImage = svgData(
	'<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180"><rect width="320" height="180" rx="12" fill="#eff6ff"/><rect x="24" y="28" width="136" height="18" rx="4" fill="#18181b"/><rect x="24" y="60" width="152" height="10" rx="3" fill="#52525b"/><rect x="24" y="80" width="128" height="10" rx="3" fill="#71717a"/><rect x="24" y="114" width="104" height="32" rx="6" fill="#2563eb"/><rect x="196" y="28" width="100" height="124" rx="10" fill="#ffffff" stroke="#93c5fd" stroke-width="2"/><path d="M214 118l24-30 18 22 14-16 14 24H214z" fill="#3b82f6"/></svg>',
);

const incomingCommit = {
	authorEmail: "author@example.com",
	authorName: "Алексей Мачулин",
	oid: "3321fde840823e99df2f40f64fed11dc6c4af324",
	timestamp: 1_794_169_891,
};

const meta = {
	title: "core/extensions/git/core/GitConflict/ConflictFileView",
	component: ConflictFileView,
	decorators: [
		(Story) => (
			<div className="h-dvh">
				<Story />
			</div>
		),
	],
	parameters: { layout: "fullscreen" },
} satisfies Meta<typeof ConflictFileView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ImageBothModified: Story = {
	args: {
		date: "18 сентября",
		incoming: { imageUrl: incomingImage, oid: "fc0ed2be", size: 28410 },
		incomingCommit,
		mine: { imageUrl: mineImage, oid: "9ad2118a", size: 24120 },
		onResolve: () => {},
		path: "korotkie-video/iteraciya-1-oktyabr-2026/scenarii/scenarii-k-semke-14-7.webp",
	},
};

export const ImageDeletedInRepository: Story = {
	args: {
		date: "18 сентября",
		incoming: null,
		incomingCommit,
		mine: { imageUrl: mineImage, oid: "9ad2118a", size: 24120 },
		onResolve: () => {},
		path: "korotkie-video/scenarii/scenarii-k-semke-14-7.webp",
	},
};

export const ImageLongPathAndAuthor: Story = {
	args: {
		date: "18 сентября",
		incoming: { imageUrl: incomingImage, oid: "fc0ed2be", size: 28410 },
		incomingCommit: {
			...incomingCommit,
			authorName: "Константин Константинопольский-Задунайский",
		},
		mine: { imageUrl: mineImage, oid: "9ad2118a", size: 24120 },
		onResolve: () => {},
		path: "korotkie-video/iteraciya-1-oktyabr-2026/очень-длинная-директория-для-проверки-переполнения/scenarii-k-semke-14-25-screen-comparison.webp",
	},
};

export const ImagePreviewUnavailable: Story = {
	args: {
		date: "18 сентября",
		incoming: { oid: "fc0ed2be", size: 28410 },
		incomingCommit,
		mine: { imageUrl: mineImage, oid: "9ad2118a", size: 24120 },
		onResolve: () => {},
		path: "korotkie-video/scenarii/scenarii-k-semke-14-24.webp",
	},
};

export const ImageDeletedLocally: Story = {
	args: {
		date: "18 сентября",
		incoming: { imageUrl: incomingImage, oid: "fc0ed2be", size: 28410 },
		incomingCommit,
		mine: null,
		onResolve: () => {},
		path: "korotkie-video/scenarii/scenarii-k-semke-14-9.webp",
	},
};

export const ImageNoIncomingCommit: Story = {
	args: {
		date: null,
		incoming: { imageUrl: incomingImage, oid: "fc0ed2be", size: 28410 },
		incomingCommit: null,
		mine: { imageUrl: mineImage, oid: "9ad2118a", size: 24120 },
		onResolve: () => {},
		path: "korotkie-video/scenarii/scenarii-k-semke-14-12.webp",
	},
};

export const ImageLoading: Story = {
	args: {
		date: "18 сентября",
		incoming: { loading: true, oid: "fc0ed2be", size: 28410 },
		incomingCommit,
		mine: { imageUrl: mineImage, oid: "9ad2118a", size: 24120 },
		onResolve: () => {},
		path: "korotkie-video/scenarii/scenarii-k-semke-14-18.webp",
	},
};

export const BinaryFile: Story = {
	args: {
		date: "18 сентября",
		incoming: { oid: "bbbbbbbbbb", size: 4096 },
		incomingCommit,
		mine: { oid: "aaaaaaaaaa", size: 2048 },
		onResolve: () => {},
		path: "operations/handbook.docx",
	},
};
