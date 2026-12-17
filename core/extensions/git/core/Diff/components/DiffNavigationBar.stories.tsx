import type { Meta, StoryObj } from "@storybook/react";
import { DiffNavigationBar, type DiffNavigationBarNavigation } from "./DiffNavigationBar";

const TWO_HOURS_AGO = Date.UTC(2026, 9, 15, 12, 0, 0);
const TWO_DAYS_AGO = Date.UTC(2026, 9, 13, 14, 0, 0);

const sampleNavigation: DiffNavigationBarNavigation = {
	counter: "1",
	total: 3,
	hasStops: true,
	onlyChangesEnabled: false,
	counterTitle: "Изменения в статье",
	previousLabel: "Предыдущее изменение",
	nextLabel: "Следующее изменение",
	toggleLabel: "Только изменения: схлопнуть абзацы без правок",
	onPrevious: () => {},
	onNext: () => {},
	onToggleOnlyChanges: () => {},
};

const meta: Meta<typeof DiffNavigationBar> = {
	title: "core/extensions/git/core/Diff/DiffNavigationBar",
	component: DiffNavigationBar,
	parameters: {
		layout: "centered",
	},
	args: {
		ariaLabel: "Навигация по изменениям",
	},
};

export default meta;
type Story = StoryObj<typeof DiffNavigationBar>;

export const DiffOnly: Story = {
	args: {
		navigation: sampleNavigation,
	},
};

export const CommitWithDiff: Story = {
	args: {
		navigation: sampleNavigation,
		revision: {
			info: {
				kind: "commit",
				oid: "fee525e1ced9f181e9cd0624d77511e7b81b01cc",
				authorName: "Nikita Voronov",
				timestamp: TWO_HOURS_AGO,
			},
			exitLabel: "Вернуться к текущей версии",
			onExit: () => {},
		},
	},
};

export const CommitWithoutDiff: Story = {
	args: {
		revision: {
			info: {
				kind: "commit",
				oid: "fee525e1ced9f181e9cd0624d77511e7b81b01cc",
				authorName: "Nikita Voronov",
				timestamp: TWO_HOURS_AGO,
			},
			exitLabel: "Вернуться к текущей версии",
			onExit: () => {},
		},
	},
};

export const CommitLongAuthor: Story = {
	args: {
		navigation: sampleNavigation,
		revision: {
			info: {
				kind: "commit",
				oid: "fee525e1ced9f181e9cd0624d77511e7b81b01cc",
				authorName: "Александра Константиновна Добровольская-Смирнова",
				timestamp: TWO_HOURS_AGO,
			},
			exitLabel: "Вернуться к текущей версии",
			onExit: () => {},
		},
	},
};

export const CommitHashFallback: Story = {
	args: {
		revision: {
			info: {
				kind: "commit",
				oid: "fee525e1ced9f181e9cd0624d77511e7b81b01cc",
			},
			exitLabel: "Вернуться к текущей версии",
			onExit: () => {},
		},
	},
};

export const CompareWithDiff: Story = {
	args: {
		navigation: sampleNavigation,
		revision: {
			info: {
				kind: "compare",
				oldOid: "dbf3b1f1ced9f181e9cd0624d77511e7b81b01cc",
				newOid: "fee525e1ced9f181e9cd0624d77511e7b81b01cc",
				oldTimestamp: TWO_DAYS_AGO,
				newTimestamp: TWO_HOURS_AGO,
			},
			exitLabel: "Вернуться к текущей версии",
			onExit: () => {},
		},
	},
};

export const CompareWithoutDiff: Story = {
	args: {
		revision: {
			info: {
				kind: "compare",
				oldOid: "dbf3b1f1ced9f181e9cd0624d77511e7b81b01cc",
				newOid: "fee525e1ced9f181e9cd0624d77511e7b81b01cc",
				oldTimestamp: TWO_DAYS_AGO,
				newTimestamp: TWO_HOURS_AGO,
			},
			exitLabel: "Вернуться к текущей версии",
			onExit: () => {},
		},
	},
};
