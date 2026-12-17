import LucideIconComponent from "@components/Atoms/Icon/LucideIcon";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { AnimatedIconTriggerContext, animatedIconLoaders, useAnimatedIconTrigger } from "@ui-kit/AnimatedIcon";
import { IconButton } from "@ui-kit/Button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";
import { expect, userEvent, waitFor, within } from "storybook/test";

const ICONS = Object.keys(animatedIconLoaders).sort();

const ICON_CLASSES = { 16: "h-4 w-4", 24: "h-6 w-6" } as const;

interface GalleryProps {
	size: keyof typeof ICON_CLASSES;
}

const StaticIcon = ({ code, className }: { code: string; className: string }) => {
	const Component = LucideIconComponent(code);
	return Component ? <Component className={className} /> : null;
};

const HoverCell = ({ code, iconClassName }: { code: string; iconClassName: string }) => {
	const { hub, handlers } = useAnimatedIconTrigger<HTMLButtonElement>({ focus: "always" });
	return (
		<AnimatedIconTriggerContext.Provider value={hub}>
			<button
				className="flex cursor-pointer items-center gap-2 rounded-md border px-2 py-1.5 text-left hover:bg-secondary-bg-hover focus:bg-secondary-bg-hover focus:outline-hidden"
				type="button"
				{...handlers}
			>
				<Icon className={iconClassName} icon={code} />
				<StaticIcon className={`${iconClassName} text-muted`} code={code} />
				<span className="min-w-0 flex-1 truncate text-xs">{code}</span>
			</button>
		</AnimatedIconTriggerContext.Provider>
	);
};

const Gallery = ({ size }: GalleryProps) => {
	const iconClassName = ICON_CLASSES[size];
	return (
		<div className="flex h-screen flex-col gap-6 overflow-y-auto p-4">
			<div className="flex flex-col gap-2">
				<div className="text-xs text-muted">
					{ICONS.length} icons: hover or Tab to a cell (behaves like a menu item), static icon next to it for
					comparison
				</div>
				<div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
					{ICONS.map((code) => (
						<HoverCell code={code} iconClassName={iconClassName} key={code} />
					))}
				</div>
			</div>
			<div className="flex flex-col gap-2">
				<div className="text-xs text-muted">DropdownMenu: arrow keys or hover highlight</div>
				<DropdownMenu>
					<DropdownMenuTrigger asChild>
						<IconButton className="self-start" icon="ellipsis" variant="outline" />
					</DropdownMenuTrigger>
					<DropdownMenuContent className="max-h-96 overflow-y-auto">
						{ICONS.map((code) => (
							<DropdownMenuItem key={code}>
								<Icon className={iconClassName} icon={code} />
								{code}
							</DropdownMenuItem>
						))}
					</DropdownMenuContent>
				</DropdownMenu>
			</div>
		</div>
	);
};

const meta = {
	title: "core/ui-kit/components/AnimatedIcon/Gallery",
	component: Gallery,
	parameters: { layout: "fullscreen" },
	args: { size: 16 },
	argTypes: { size: { control: "inline-radio", options: [16, 24] } },
} satisfies Meta<typeof Gallery>;

export default meta;
type Story = StoryObj<typeof meta>;

export const All: Story = {};

export const Large: Story = { args: { size: 24 } };

export const MenuOpen: Story = {
	play: async ({ canvasElement }) => {
		const body = within(canvasElement.ownerDocument.body);
		const trigger = within(canvasElement).getAllByRole("button").at(-1) as HTMLElement;
		await userEvent.click(trigger);
		const items = await body.findAllByTestId("dropdown-item");
		await userEvent.keyboard("{ArrowDown}{ArrowDown}");
		await waitFor(() => expect(items[1]).toHaveFocus());
	},
};
