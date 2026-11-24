import type {
	BillingPeriodCode,
	GesCloudApi,
	GesCloudPaymentMethod,
	GesCloudSubscription,
	GesCloudTariff,
} from "@ext/enterprise-cloud/GesCloudApi";
import { useIsCurrentOrganizationOwner } from "@ext/enterprise-cloud/ui-logic/stores/GesCloudOrganizationStore/useIsCurrentOrganizationOwner";
import { formatBillingDate } from "@ext/enterprise-cloud/utils/formatBillingDate";
import { formatCurrency } from "@ext/enterprise-cloud/utils/formatCurrency";
import t, { pluralize } from "@ext/localization/locale/translate";
import { AnimatedNumber } from "@ui-kit/AnimatedNumber";
import { useState } from "react";
import { BillingCard } from "../BillingSection";
import { AddSeatsControls } from "./AddSeatsControls";
import { PaidPlanFooter } from "./PaidPlanFooter";
import { ResumeSubscriptionButton } from "./ResumeSubscriptionButton";
import { SeatsUsage } from "./SeatsUsage";
import { findTariff, getYearlyDiscountPercent } from "./tariffPricing";
import { YearlyPeriodSwitch } from "./YearlyPeriodSwitch";

interface PaidPlanCardProps {
	gesCloudApi: GesCloudApi;
	subscription: GesCloudSubscription;
	billingPeriod: BillingPeriodCode;
	tariffs: GesCloudTariff[];
	defaultPaymentMethod: GesCloudPaymentMethod | undefined;
	onChanged: () => void;
}

export const PaidPlanCard = ({
	gesCloudApi,
	subscription,
	billingPeriod,
	tariffs,
	defaultPaymentMethod,
	onChanged,
}: PaidPlanCardProps) => {
	const { maxSeats, occupiedSeats } = subscription.seatsInfo;
	const { cancelScheduledAt, currentPeriodEnd } = subscription;
	const isOwner = useIsCurrentOrganizationOwner();
	const [seatsCount, setSeatsCount] = useState(maxSeats);
	const [isAnnualSelected, setIsAnnualSelected] = useState(false);
	const isLegalEntity = subscription.billingMode === "legal_entity";
	const upgradeToAnnual = billingPeriod === "month" && isAnnualSelected;
	const tariff = findTariff(tariffs, upgradeToAnnual ? "year" : billingPeriod);

	return (
		<BillingCard>
			<div className="flex flex-col gap-4 p-4">
				<div className="flex items-start justify-between gap-4">
					<div className="flex flex-col">
						<span className="font-semibold text-base">
							{t("enterprise-cloud.org-settings.billing.tariff.company")}
						</span>
						<span className="text-muted-foreground text-sm">
							{cancelScheduledAt && currentPeriodEnd
								? t("enterprise-cloud.org-settings.billing.tariff.active-until").replace(
										"{date}",
										formatBillingDate(currentPeriodEnd, "day-month"),
									)
								: t("enterprise-cloud.org-settings.billing.your-plan")}
						</span>
					</div>
					{cancelScheduledAt ? (
						isOwner && <ResumeSubscriptionButton gesCloudApi={gesCloudApi} onResumed={onChanged} />
					) : (
						<YearlyPeriodSwitch
							checked={billingPeriod === "year" || upgradeToAnnual}
							disabled={billingPeriod === "year" || isLegalEntity}
							disabledReason={
								billingPeriod === "month" && isLegalEntity
									? t("enterprise-cloud.org-settings.billing.tariff.yearly-legal-entity-unavailable")
									: undefined
							}
							discountPercent={getYearlyDiscountPercent(tariffs)}
							onCheckedChange={setIsAnnualSelected}
						/>
					)}
				</div>
				<div className="flex flex-wrap items-end justify-between gap-4">
					<div className="flex flex-col gap-4">
						{tariff && <PlanPrice seatsCount={seatsCount} tariff={tariff} />}
						<SeatsUsage occupied={occupiedSeats} total={maxSeats} />
					</div>
					{!cancelScheduledAt && (
						<AddSeatsControls
							gesCloudApi={gesCloudApi}
							onChanged={onChanged}
							onSeatsCountChange={setSeatsCount}
							seatsCount={seatsCount}
							subscription={subscription}
							upgradeToAnnual={upgradeToAnnual}
						/>
					)}
				</div>
			</div>
			<PaidPlanFooter
				defaultPaymentMethod={defaultPaymentMethod}
				onChanged={onChanged}
				subscription={subscription}
			/>
		</BillingCard>
	);
};

const PlanPrice = ({ seatsCount, tariff }: { seatsCount: number; tariff: GesCloudTariff }) => {
	const periodLabel =
		tariff.billingPeriod === "year"
			? t("enterprise-cloud.org-settings.billing.tariff.per-year")
			: t("enterprise-cloud.org-settings.billing.tariff.per-month");
	const editors = pluralize(
		seatsCount,
		{
			one: t("enterprise-cloud.org-settings.billing.tariff.editors.one"),
			few: t("enterprise-cloud.org-settings.billing.tariff.editors.few"),
			many: t("enterprise-cloud.org-settings.billing.tariff.editors.many"),
		},
		false,
	);

	return (
		<div className="flex flex-col">
			<span className="flex items-baseline gap-2">
				<AnimatedNumber
					className="font-semibold text-2xl"
					value={formatCurrency(seatsCount * Number(tariff.paymentPerPeriod), tariff.currency)}
				/>
				<span className="text-muted-foreground text-sm">{periodLabel}</span>
			</span>
			<span className="text-muted-foreground text-sm">
				<AnimatedNumber value={String(seatsCount)} /> {editors} ×{" "}
				{tariff.billingPeriod === "year"
					? t("enterprise-cloud.org-settings.billing.tariff.price-per-month-of-period")
							.replace("{price}", formatCurrency(tariff.pricePerMonth, tariff.currency))
							.replace("{months}", String(tariff.monthsPerPeriod))
					: formatCurrency(tariff.paymentPerPeriod, tariff.currency)}
			</span>
		</div>
	);
};
