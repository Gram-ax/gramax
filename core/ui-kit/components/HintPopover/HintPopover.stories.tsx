import t from "@ext/localization/locale/translate";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "@ui-kit/Button";
import { GlassToolbar, GlassToolbarButton } from "@ui-kit/GlassToolbar";
import { HintId, HintPopover, type HintPopoverProps, useHintsStore } from "@ui-kit/HintPopover";
import { Icon } from "@ui-kit/Icon";
import { useState } from "react";

/** A one-off hint pinned to a control; it closes only by its own button or a click on that control. */
const meta = {
	title: "core/ui-kit/components/HintPopover",
	component: HintPopover,
	parameters: { layout: "fullscreen" },
	args: {
		id: HintId.SyncIncomingChanges,
		when: true,
		title: "",
		description: "",
		children: <span />,
	},
	render: (args) => <Playground {...args} />,
} satisfies Meta<typeof HintPopover>;

export default meta;
type Story = StoryObj<typeof meta>;

const resetHints = () => useHintsStore.setState({ dismissed: [], closed: [] });

const Playground = (args: HintPopoverProps) => {
	useState(resetHints);
	const [when, setWhen] = useState(args.when);
	const [clicks, setClicks] = useState(0);
	const dismissed = useHintsStore((state) => state.dismissed);

	return (
		<div className="flex h-screen flex-col justify-between p-4">
			<div className="flex items-center gap-3 text-sm">
				<Button
					onClick={() => {
						resetHints();
						setWhen(true);
					}}
					size="sm"
					variant="outline"
				>
					Show again
				</Button>
				<Button onClick={() => setWhen(!when)} size="sm" variant="outline">
					when: {String(when)}
				</Button>
				<span className="text-muted">
					sync clicks: {clicks} · dismissed forever: [{dismissed.join(", ")}]
				</span>
			</div>
			<GlassToolbar className="w-fit">
				<HintPopover
					{...args}
					description={args.description || t("git.sync.hint.description")}
					title={args.title || t("git.sync.hint.title")}
					when={when}
				>
					{(open) => (
						<GlassToolbarButton
							onClick={() => setClicks((count) => count + 1)}
							tooltipHidden={open}
							tooltipText={t("sync")}
						>
							<Icon icon="refresh-cw" />
						</GlassToolbarButton>
					)}
				</HintPopover>
			</GlassToolbar>
		</div>
	);
};

/** Pinned to the sync button in the left corner, as in the catalog. */
export const Default: Story = {};

/** A longer text wraps inside the fixed width. */
export const LongText: Story = {
	args: {
		title: "В хранилище есть новые изменения, которые пока не попали в ваш каталог",
		description:
			"Синхронизируйте каталог, чтобы получить их. Чем дольше каталог не синхронизирован, тем выше шанс конфликта при публикации: другой пользователь мог изменить те же статьи.",
	},
};

/** The condition is off: the enter animation plays when `when` turns on. */
export const Waiting: Story = { args: { when: false } };
