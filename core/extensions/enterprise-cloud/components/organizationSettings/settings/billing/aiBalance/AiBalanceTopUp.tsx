import { usePlatform } from "@core-ui/hooks/usePlatform";
import type { GesCloudAiWallet, GesCloudApi, PaymentChannelCode } from "@ext/enterprise-cloud/GesCloudApi";
import { useGesCloudAnalytics } from "@ext/enterprise-cloud/ui-logic/analytics/GesCloudAnalyticsProvider";
import { formatCurrency } from "@ext/enterprise-cloud/utils/formatCurrency";
import { getAcquiringReturnUrl } from "@ext/enterprise-cloud/utils/getAcquiringReturnUrl";
import t from "@ext/localization/locale/translate";
import { Input } from "@ui-kit/Input";
import { ToggleGroup, ToggleGroupItem } from "@ui-kit/ToggleGroup";
import { useRef, useState } from "react";
import { openPaymentResult } from "../../../../payModals/openPaymentResult";
import { PayButton } from "../PayButton";

const TOP_UP_MIN_AMOUNT = 500;
const TOP_UP_PRESETS = [500, 1000, 3000, 5000];
const TOP_UP_DEFAULT_AMOUNT = "1000";

interface AiBalanceTopUpProps {
	gesCloudApi: GesCloudApi;
	wallet: GesCloudAiWallet;
	onToppedUp: () => Promise<void>;
	onPaymentCreated: () => void;
}

export const AiBalanceTopUp = ({ gesCloudApi, wallet, onToppedUp, onPaymentCreated }: AiBalanceTopUpProps) => {
	const { isTauri } = usePlatform();
	const analytics = useGesCloudAnalytics();
	const [amount, setAmount] = useState(TOP_UP_DEFAULT_AMOUNT);
	const trackedAmountRef = useRef(TOP_UP_DEFAULT_AMOUNT);
	const [channelInProgress, setChannelInProgress] = useState<PaymentChannelCode | null>(null);
	const [error, setError] = useState<string | null>(null);
	const idempotenceKeyRef = useRef<{ key: string; params: string } | null>(null);

	const getIdempotenceKey = (channel: PaymentChannelCode) => {
		const params = `${amount}:${channel}`;
		if (idempotenceKeyRef.current?.params !== params)
			idempotenceKeyRef.current = { key: globalThis.crypto.randomUUID(), params };
		return idempotenceKeyRef.current.key;
	};

	const trackAmountChange = (value: string, source: "preset" | "input") => {
		const parsed = Number(value);
		if (!value || !Number.isFinite(parsed) || value === trackedAmountRef.current) return;
		trackedAmountRef.current = value;
		analytics?.track({ name: "ai_wallet_topup_amount_changed", props: { amount: parsed, source } });
	};

	const selectPreset = (value: string) => {
		if (!value) return;
		setAmount(value);
		trackAmountChange(value, "preset");
	};

	const topUp = async (channel: PaymentChannelCode) => {
		setChannelInProgress(channel);
		setError(null);
		try {
			const result = await gesCloudApi.topUpAiWallet(getIdempotenceKey(channel), {
				amount: Number(amount),
				currency: wallet.currency,
				returnUrl: getAcquiringReturnUrl(isTauri),
				paymentChannel: channel,
			});
			await openPaymentResult(gesCloudApi, isTauri, result);
			onPaymentCreated();
			if (result.status === "succeeded") await onToppedUp();
		} catch {
			setError(t("enterprise-cloud.org-settings.ai-wallet.modal.pay-error"));
		} finally {
			setChannelInProgress(null);
		}
	};

	const isAmountValid = Number.isFinite(Number(amount)) && Number(amount) >= TOP_UP_MIN_AMOUNT;

	return (
		<div className="flex flex-col items-end gap-3">
			<div className="flex items-center gap-3">
				<Input
					className="w-36 text-right"
					disabled={Boolean(channelInProgress)}
					min={TOP_UP_MIN_AMOUNT}
					onBlur={() => trackAmountChange(amount, "input")}
					onChange={(event) => setAmount(event.target.value)}
					placeholder={t("enterprise-cloud.org-settings.ai-wallet.modal.amount-placeholder")}
					type="number"
					value={amount}
				/>
				<PayButton
					billingMode={wallet.billingMode}
					channelInProgress={channelInProgress}
					disabled={!isAmountValid}
					onPay={(channel) => void topUp(channel)}
					text={t("enterprise-cloud.org-settings.ai-wallet.top-up")}
				/>
			</div>
			<ToggleGroup
				className="flex-wrap justify-end gap-2"
				onValueChange={selectPreset}
				type="single"
				value={amount}
			>
				{TOP_UP_PRESETS.map((preset) => (
					<ToggleGroupItem
						className="h-8 rounded-full border border-primary-border px-3 font-normal text-sm hover:bg-transparent hover:text-primary-fg data-[state=on]:border-primary-fg data-[state=on]:bg-secondary-bg data-[state=on]:hover:bg-secondary-bg"
						key={preset}
						size="sm"
						value={String(preset)}
					>
						+{formatCurrency(preset, wallet.currency)}
					</ToggleGroupItem>
				))}
			</ToggleGroup>
			{!isAmountValid && (
				<span className="text-destructive text-sm">
					{t("enterprise-cloud.org-settings.ai-wallet.modal.amount-invalid").replace(
						"{minAmount}",
						formatCurrency(TOP_UP_MIN_AMOUNT, wallet.currency),
					)}
				</span>
			)}
			{error && <span className="text-destructive text-sm">{error}</span>}
		</div>
	);
};
