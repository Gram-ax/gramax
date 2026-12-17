import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { userEvent, within } from "storybook/test";
import type { MetricsInterval } from "../../utils";
import MetricsDateFilter from "./MetricsDateFilter";

const DateFilterPreview = ({ withAllTime = false }: { withAllTime?: boolean }) => {
	const [interval, setInterval] = useState<MetricsInterval>("last28Days");
	const [allTimeActive, setAllTimeActive] = useState(false);
	const [dateRange, setDateRange] = useState({ startDate: "2026-11-18", endDate: "2026-12-16" });

	return (
		<div className="flex min-h-96 items-start justify-end p-8">
			<MetricsDateFilter
				allTime={
					withAllTime
						? {
								label: "За всё время",
								isActive: allTimeActive,
								onSelect: () => setAllTimeActive(true),
							}
						: undefined
				}
				dateRange={dateRange}
				disabled={false}
				interval={interval}
				label={allTimeActive ? "За всё время" : undefined}
				onChange={async (nextInterval, startDate, endDate) => {
					setAllTimeActive(false);
					setInterval(nextInterval);
					setDateRange({ startDate, endDate });
				}}
			/>
		</div>
	);
};

const meta = {
	title: "core/extensions/enterprise/admin/settings/metrics/MetricsDateFilter",
	component: DateFilterPreview,
	parameters: { layout: "padded" },
} satisfies Meta<typeof DateFilterPreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Open: Story = {
	args: {
		withAllTime: false,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const trigger = canvas.getByRole("button");
		await userEvent.click(trigger);
		const body = within(canvasElement.ownerDocument.body);
		await body.findByTestId("dropdown-content");
	},
};

export const OpenWithAllTime: Story = {
	args: {
		withAllTime: true,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const trigger = canvas.getByRole("button");
		await userEvent.click(trigger);
		const body = within(canvasElement.ownerDocument.body);
		await body.findByText("За всё время");
	},
};
