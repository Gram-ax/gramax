import type { BillingModeCode, PaymentChannelCode } from "@ext/enterprise-cloud/GesCloudApi";
import t from "@ext/localization/locale/translate";
import { AnimatedNumber } from "@ui-kit/AnimatedNumber";
import { Button } from "@ui-kit/Button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTriggerButton } from "@ui-kit/Dropdown";
import { DisabledReason } from "@ui-kit/Tooltip";
import { type ReactNode, useState } from "react";

interface PayButtonProps {
	billingMode: BillingModeCode;
	text: ReactNode;
	disabled: boolean;
	channelInProgress: PaymentChannelCode | null;
	onPay: (channel: PaymentChannelCode) => void;
	disabledReason?: string;
	className?: string;
}

// Enabled and disabled states share one element tree: a remount would restart the amount animation.
export const PayButton = ({
	billingMode,
	text,
	disabled,
	channelInProgress,
	onPay,
	disabledReason,
	className,
}: PayButtonProps) => {
	const [isMenuOpen, setIsMenuOpen] = useState(false);

	if (channelInProgress)
		return (
			<Button className={className} disabled iconClassName="animate-spin" startIcon="loader-circle">
				{text}
			</Button>
		);

	const reason = disabled ? disabledReason : undefined;

	if (billingMode === "individual")
		return (
			<DisabledReason disabled={Boolean(reason)} reason={reason}>
				<Button className={className} disabled={disabled} onClick={() => onPay("online_payment")}>
					{text}
				</Button>
			</DisabledReason>
		);

	return (
		<DropdownMenu onOpenChange={(open) => setIsMenuOpen(open && !disabled)} open={isMenuOpen && !disabled}>
			<DisabledReason disabled={Boolean(reason)} reason={reason}>
				<DropdownMenuTriggerButton className={className} disabled={disabled} endIcon="chevron-down">
					{text}
				</DropdownMenuTriggerButton>
			</DisabledReason>
			<DropdownMenuContent align="end">
				<DropdownMenuItem onSelect={() => onPay("bank_transfer")}>
					{t("enterprise-cloud.org-settings.subscription.payment.create-invoice")}
				</DropdownMenuItem>
				<DropdownMenuItem onSelect={() => onPay("online_payment")}>
					{t("enterprise-cloud.org-settings.subscription.payment.pay-by-card")}
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
};

export const PayAmountText = ({ amount }: { amount: string | null }) => {
	if (!amount) return t("enterprise-cloud.org-settings.subscription.payment.pay");

	const [before, after] = t("enterprise-cloud.org-settings.subscription.payment.pay-amount").split("{amount}");
	return (
		<span>
			{before}
			<AnimatedNumber value={amount} />
			{after}
		</span>
	);
};
