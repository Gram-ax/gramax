import { ConflictInfo } from "@ext/git/core/Diff/components/ConflictPanel/ConflictInfo";
import {
	ConflictPanelHeader,
	type ConflictVersion,
} from "@ext/git/core/Diff/components/ConflictPanel/ConflictPanelHeader";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { userEvent, within } from "storybook/test";

type Choice = "mine" | "incoming" | "mine-incoming";

const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();

const versions = (author: string, both = false): ConflictVersion<Choice>[] => [
	{ label: "Моя", tone: "mine", value: "mine" },
	{ date: twoDaysAgo, label: author, tone: "incoming", value: "incoming" },
	...(both ? [{ label: "Обе", tone: "both" as const, value: "mine-incoming" as const }] : []),
];

const info = (
	<ConflictInfo
		here="Вы оба изменили этот блок, но по-разному. Выберите версию или поправьте текст в статье."
		hereLabel="Здесь"
		howLabel="Как работают конфликты"
		onlyIncoming="есть только в другой версии"
		onlyMine="есть только у вас"
		pending="Пока вы не выбрали, в статье стоит ваша версия. Текст можно и просто поправить в статье."
		why="Два человека изменили одно и то же по-разному, поэтому решаете вы."
	/>
);

interface PanelProps {
	title: string;
	author: string;
	both?: boolean;
	initial?: Choice | null;
	width?: number;
}

const Panel = ({ author, both, initial = null, title, width = 640 }: PanelProps) => {
	const [chosen, setChosen] = useState<Choice | null>(initial);
	return (
		<div className="rounded-lg border border-secondary-border bg-primary-bg" style={{ width }}>
			<ConflictPanelHeader<Choice>
				chosen={chosen}
				info={info}
				infoLabel="Что такое конфликт"
				onChoose={setChosen}
				title={title}
				versions={versions(author, both)}
				versionsLabel="Версия"
			/>
		</div>
	);
};

const meta = {
	title: "core/extensions/git/core/Diff/ConflictPanel/ConflictPanelHeader",
	component: Panel,
	parameters: { layout: "padded" },
} satisfies Meta<typeof Panel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Open: Story = {
	args: { author: "Денис Кольцов", title: "Конфликт: вы оба изменили этот блок" },
};

export const TakenIncoming: Story = {
	args: { author: "Денис Кольцов", initial: "incoming", title: "Конфликт: вы оба изменили этот блок" },
};

export const BothAdded: Story = {
	args: {
		author: "Мария Орлова",
		both: true,
		initial: "mine-incoming",
		title: "Конфликт: вы оба добавили новый блок",
	},
};

/** A narrow article wraps the versions under the title and cuts the long name. */
export const Narrow: Story = {
	args: {
		author: "Константин Константинопольский-Задунайский",
		title: "Конфликт: вы изменили статью, в другой версии она удалена",
		width: 360,
	},
};

export const InfoOpen: Story = {
	args: { author: "Денис Кольцов", title: "Конфликт: вы оба изменили этот блок" },
	play: async ({ canvasElement }) => {
		await userEvent.hover(within(canvasElement).getByRole("button", { name: "Что такое конфликт" }));
	},
};
