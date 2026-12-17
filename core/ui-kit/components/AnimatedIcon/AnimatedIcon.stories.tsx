import type { Meta, StoryObj } from "@storybook/react-vite";
import { animatedIconLoaders, PlayAnimatedIcon } from "@ui-kit/AnimatedIcon";
import { IconButton } from "@ui-kit/Button";
import { CopyButton } from "@ui-kit/CopyButton";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";
import { useState } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";

const ICONS = Object.keys(animatedIconLoaders) as (keyof typeof animatedIconLoaders)[];

const meta = {
	title: "core/ui-kit/components/AnimatedIcon",
	parameters: { layout: "centered" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
	<div className="flex flex-col gap-2">
		<div className="text-xs text-muted">{title}</div>
		<div className="flex items-center gap-2">{children}</div>
	</div>
);

export const InMenu: Story = {
	render: () => (
		<div className="flex h-72 flex-col gap-4">
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<IconButton icon="ellipsis" variant="outline" />
				</DropdownMenuTrigger>
				<DropdownMenuContent>
					{ICONS.map((icon) => (
						<DropdownMenuItem key={icon}>
							<Icon icon={icon} />
							{icon}
						</DropdownMenuItem>
					))}
				</DropdownMenuContent>
			</DropdownMenu>
		</div>
	),
	play: async ({ canvasElement }) => {
		const body = within(canvasElement.ownerDocument.body);
		await userEvent.click(within(canvasElement).getByRole("button"));
		const items = await body.findAllByTestId("dropdown-item");
		await userEvent.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}");
		await waitFor(() => expect(items[2]).toHaveFocus());
	},
};

export const StaticOutsideTriggers: Story = {
	render: () => (
		<Section title="Icon outside a trigger stays static">
			{ICONS.map((icon) => (
				<Icon className="h-5 w-5" icon={icon} key={icon} />
			))}
		</Section>
	),
};

const PlayOnceDemo = () => {
	const [play, setPlay] = useState(false);
	return (
		<div className="flex flex-col gap-4">
			<Section title="Played once by the caller, not by hover">
				<PlayAnimatedIcon play={play}>
					<Icon className="h-6 w-6" icon="triangle-alert" />
				</PlayAnimatedIcon>
				<button
					className="rounded-md border px-2 py-1 text-xs"
					onClick={() => setPlay((value) => !value)}
					type="button"
				>
					{play ? "Reset" : "Play"}
				</button>
			</Section>
			<Section title="CopyButton: copy turns into an animated check">
				<CopyButton text="https://app.gram.ax" />
			</Section>
		</div>
	);
};

export const PlayOnce: Story = {
	render: () => <PlayOnceDemo />,
};
