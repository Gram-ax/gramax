import type { Meta, StoryObj } from "@storybook/react-vite";
import { AnimatedNumber } from "@ui-kit/AnimatedNumber";
import { Button } from "@ui-kit/Button";
import { NumberStepper } from "@ui-kit/NumberStepper";
import { useState } from "react";

/** A formatted number whose digits roll to the new value, odometer-style, each time it changes. */
const meta = {
	title: "core/ui-kit/components/AnimatedNumber",
	component: AnimatedNumber,
	args: { value: "" },
	render: () => <Playground />,
} satisfies Meta<typeof AnimatedNumber>;

export default meta;
type Story = StoryObj<typeof meta>;

const PRICE_PER_SEAT = 1650;
const PRORATION = 0.53;

const formatRub = (amount: number) =>
	new Intl.NumberFormat("ru-RU", {
		style: "currency",
		currency: "RUB",
		currencyDisplay: "narrowSymbol",
		trailingZeroDisplay: "stripIfInteger",
		maximumFractionDigits: 2,
		useGrouping: "min2",
	}).format(amount);

const Playground = () => {
	const [seats, setSeats] = useState(6);
	const [isProrated, setIsProrated] = useState(false);
	const amount = seats * PRICE_PER_SEAT * (isProrated ? PRORATION : 1);

	return (
		<div className="flex flex-col items-start gap-4 p-4">
			<AnimatedNumber className="font-semibold text-2xl" value={formatRub(amount)} />
			<Button className="min-w-56">
				<span>
					Оплатить <AnimatedNumber value={formatRub(amount)} />
				</span>
			</Button>
			<div className="flex items-center gap-3">
				<NumberStepper min={1} onChange={setSeats} value={seats} />
				<Button onClick={() => setIsProrated(!isProrated)} variant="outline">
					{isProrated ? "Full period" : "Prorated"}
				</Button>
			</div>
		</div>
	);
};

export const Default: Story = {};
