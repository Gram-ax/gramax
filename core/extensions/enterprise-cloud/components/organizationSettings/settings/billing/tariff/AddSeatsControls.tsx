import type {
	GesCloudApi,
	GesCloudChangePeriodPaymentInfo,
	GesCloudPaymentInfo,
	GesCloudSubscription,
} from "@ext/enterprise-cloud/GesCloudApi";
import { formatBillingDate } from "@ext/enterprise-cloud/utils/formatBillingDate";
import { formatCurrency } from "@ext/enterprise-cloud/utils/formatCurrency";
import t, { pluralize } from "@ext/localization/locale/translate";
import { IconButton } from "@ui-kit/Button";
import { NumberStepper } from "@ui-kit/NumberStepper";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { useSeatsPurchase } from "../../../../payModals/useSeatsPurchase";
import { PayAmountText, PayButton } from "../PayButton";

interface AddSeatsControlsProps {
	gesCloudApi: GesCloudApi;
	subscription: GesCloudSubscription;
	seatsCount: number;
	onSeatsCountChange: (seatsCount: number) => void;
	upgradeToAnnual: boolean;
	onChanged: () => void;
}

export const AddSeatsControls = ({
	gesCloudApi,
	subscription,
	seatsCount,
	onSeatsCountChange,
	upgradeToAnnual,
	onChanged,
}: AddSeatsControlsProps) => {
	const { maxSeats } = subscription.seatsInfo;
	const hasAddedSeats = seatsCount > maxSeats;
	const canPay = hasAddedSeats || upgradeToAnnual;

	const { paymentInfo, annualUpgradeInfo, isInfoLoading, channelInProgress, error, pay } = useSeatsPurchase({
		gesCloudApi,
		totalSeatsCount: seatsCount,
		upgradeToAnnual,
		enabled: canPay,
		onPurchased: onChanged,
	});

	const quote = upgradeToAnnual ? annualUpgradeInfo : paymentInfo;
	const payAmount = quote && formatCurrency(quote.payNowAmount, quote.currency);

	return (
		<div className="flex flex-col items-end gap-2">
			<div className="flex items-center gap-3">
				<div className="relative">
					<NumberStepper
						aria-label={t("enterprise-cloud.org-settings.billing.tariff.seats-count")}
						disabled={Boolean(channelInProgress)}
						min={maxSeats}
						onChange={onSeatsCountChange}
						value={seatsCount}
					/>
					{hasAddedSeats && !channelInProgress && (
						<IconButton
							aria-label={t("enterprise-cloud.org-settings.billing.tariff.reset-seats")}
							className="absolute -top-2 -right-2 size-5 rounded-full p-0"
							icon="x"
							onClick={() => onSeatsCountChange(maxSeats)}
							size="xs"
							variant="primary"
						/>
					)}
				</div>
				<PayButton
					billingMode={subscription.billingMode}
					channelInProgress={channelInProgress}
					className="min-w-56"
					disabled={!canPay || !quote || isInfoLoading}
					disabledReason={
						canPay ? undefined : t("enterprise-cloud.org-settings.billing.tariff.pay-disabled-reason")
					}
					onPay={(channel) => void pay(channel)}
					text={<PayAmountText amount={payAmount} />}
				/>
			</div>
			<div className="min-h-7">
				{upgradeToAnnual && annualUpgradeInfo && <AnnualUpgradeHint info={annualUpgradeInfo} />}
				{!upgradeToAnnual && paymentInfo && isProratedPaymentInfo(paymentInfo) && (
					<ProratedChargeHint
						addedSeatsCount={paymentInfo.editorsCount - maxSeats}
						paymentInfo={paymentInfo}
					/>
				)}
			</div>
			{error && <span className="text-destructive text-sm">{error}</span>}
		</div>
	);
};

const AnnualUpgradeHint = ({ info }: { info: GesCloudChangePeriodPaymentInfo }) => {
	const annualAmount = formatCurrency(info.paymentPerPeriod, info.currency);
	const text =
		Number(info.prorationCredit) > 0
			? t("enterprise-cloud.org-settings.billing.tariff.annual-upgrade-with-credit")
					.replace("{amount}", annualAmount)
					.replace("{credit}", formatCurrency(info.prorationCredit, info.currency))
			: t("enterprise-cloud.org-settings.billing.tariff.annual-upgrade").replace("{amount}", annualAmount);

	return <span className="text-muted-foreground text-xs">{text}</span>;
};

type ProratedPaymentInfo = GesCloudPaymentInfo & { nextChargeAt: string; remainingDays: number; periodDays: number };

const isProratedPaymentInfo = (info: GesCloudPaymentInfo): info is ProratedPaymentInfo =>
	info.nextChargeAt !== null && info.remainingDays !== null && info.periodDays !== null;

interface ProratedChargeHintProps {
	paymentInfo: ProratedPaymentInfo;
	addedSeatsCount: number;
}

const ProratedChargeHint = ({ paymentInfo, addedSeatsCount }: ProratedChargeHintProps) => {
	const days = pluralize(paymentInfo.remainingDays, {
		one: t("enterprise-cloud.org-settings.billing.tariff.days.one"),
		few: t("enterprise-cloud.org-settings.billing.tariff.days.few"),
		many: t("enterprise-cloud.org-settings.billing.tariff.days.many"),
	});
	const period = t("enterprise-cloud.org-settings.billing.tariff.prorated-period")
		.replace("{days}", days)
		.replace("{date}", formatBillingDate(paymentInfo.nextChargeAt, "day-month"));
	const then = t(
		paymentInfo.billingPeriod === "year"
			? "enterprise-cloud.org-settings.billing.tariff.prorated-then-year"
			: "enterprise-cloud.org-settings.billing.tariff.prorated-then-month",
	).replace("{amount}", formatCurrency(paymentInfo.paymentPerPeriod, paymentInfo.currency));

	return (
		<span className="text-muted-foreground text-xs">
			{t("enterprise-cloud.org-settings.billing.tariff.prorated-for")}{" "}
			<Tooltip>
				<TooltipTrigger asChild>
					<span className="cursor-help underline decoration-dashed underline-offset-4">{period}</span>
				</TooltipTrigger>
				<TooltipContent>
					<ProrationFormula addedSeatsCount={addedSeatsCount} paymentInfo={paymentInfo} />
				</TooltipContent>
			</Tooltip>
			, {then}
		</span>
	);
};

const ProrationFormula = ({ paymentInfo, addedSeatsCount }: ProratedChargeHintProps) => {
	const seats = pluralize(addedSeatsCount, {
		one: t("enterprise-cloud.org-settings.billing.tariff.seats.one"),
		few: t("enterprise-cloud.org-settings.billing.tariff.seats.few"),
		many: t("enterprise-cloud.org-settings.billing.tariff.seats.many"),
	});
	const periodDays = pluralize(paymentInfo.periodDays, {
		one: t("enterprise-cloud.org-settings.billing.tariff.days-of.one"),
		few: t("enterprise-cloud.org-settings.billing.tariff.days-of.few"),
		many: t("enterprise-cloud.org-settings.billing.tariff.days-of.many"),
	});
	const pricePerSeat = Number(paymentInfo.paymentPerPeriod) / paymentInfo.editorsCount;

	return t("enterprise-cloud.org-settings.billing.tariff.proration-formula")
		.replace("{seats}", seats)
		.replace("{price}", formatCurrency(pricePerSeat, paymentInfo.currency))
		.replace("{days}", String(paymentInfo.remainingDays))
		.replace("{periodDays}", periodDays)
		.replace("{amount}", formatCurrency(paymentInfo.payNowAmount, paymentInfo.currency));
};
