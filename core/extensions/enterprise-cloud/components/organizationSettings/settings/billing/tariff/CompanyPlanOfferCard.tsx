import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import type {
	BillingPeriodCode,
	GesCloudApi,
	GesCloudSubscription,
	GesCloudTariff,
	PaymentChannelCode,
} from "@ext/enterprise-cloud/GesCloudApi";
import { formatCurrency } from "@ext/enterprise-cloud/utils/formatCurrency";
import t from "@ext/localization/locale/translate";
import { AnimatedNumber } from "@ui-kit/AnimatedNumber";
import { NumberStepper } from "@ui-kit/NumberStepper";
import { type ComponentProps, useState } from "react";
import { useSeatsPurchase } from "../../../../payModals/useSeatsPurchase";
import type { PayerTypeChooseModal } from "../../components/PayerTypeChooseModal";
import { BillingCard } from "../BillingSection";
import { PayAmountText, PayButton } from "../PayButton";
import { findTariff, getYearlyDiscountPercent } from "./tariffPricing";
import { YearlyPeriodSwitch } from "./YearlyPeriodSwitch";

interface CompanyPlanOfferCardProps {
	gesCloudApi: GesCloudApi;
	subscription: GesCloudSubscription;
	tariffs: GesCloudTariff[];
	onChanged: () => void;
}

export const CompanyPlanOfferCard = ({ gesCloudApi, subscription, tariffs, onChanged }: CompanyPlanOfferCardProps) => {
	const minSeatsCount = subscription.seatsInfo.freeSeatsLimit + 1;
	const [billingPeriod, setBillingPeriod] = useState<BillingPeriodCode>("month");
	const [seatsCount, setSeatsCount] = useState(minSeatsCount);
	const tariff = findTariff(tariffs, billingPeriod);

	const { paymentInfo, isInfoLoading, channelInProgress, error, pay } = useSeatsPurchase({
		gesCloudApi,
		totalSeatsCount: seatsCount,
		billingPeriod,
		enabled: true,
		onPurchased: onChanged,
	});

	const isFirstPayment = subscription.billingMode === "individual" && !subscription.hasPaymentMethod;

	const onPay = (channel: PaymentChannelCode) => {
		if (!isFirstPayment) {
			void pay(channel);
			return;
		}

		const modalId = ModalToOpenService.addModal<ComponentProps<typeof PayerTypeChooseModal>>(
			ModalToOpen.GesCloudPayerTypeChoose,
			{
				onIndividualContinue: () => pay("online_payment"),
				onLegalEntitySuccess: onChanged,
				onClose: () => ModalToOpenService.removeModal(modalId),
			},
		);
	};

	const payAmount = paymentInfo && formatCurrency(paymentInfo.payNowAmount, paymentInfo.currency);

	return (
		<BillingCard className="flex flex-col gap-4 p-4">
			<div className="flex items-center justify-between gap-4">
				<span className="font-semibold text-base">
					{t("enterprise-cloud.org-settings.billing.tariff.company")}
				</span>
				<YearlyPeriodSwitch
					checked={billingPeriod === "year"}
					discountPercent={getYearlyDiscountPercent(tariffs)}
					onCheckedChange={(checked) => setBillingPeriod(checked ? "year" : "month")}
				/>
			</div>
			<div className="flex items-center justify-between gap-4">
				{tariff && (
					<div className="flex flex-col">
						<AnimatedNumber
							className="font-semibold text-2xl"
							value={formatCurrency(tariff.pricePerMonth, tariff.currency)}
						/>
						<span className="text-muted-foreground text-sm">
							{t("enterprise-cloud.org-settings.billing.tariff.per-editor-per-month")}
						</span>
					</div>
				)}
				<NumberStepper
					aria-label={t("enterprise-cloud.org-settings.billing.tariff.seats-count")}
					disabled={Boolean(channelInProgress)}
					min={minSeatsCount}
					onChange={setSeatsCount}
					value={seatsCount}
				/>
			</div>
			{error && <span className="text-destructive text-sm">{error}</span>}
			<PayButton
				billingMode={subscription.billingMode}
				channelInProgress={channelInProgress}
				className="w-full"
				disabled={!paymentInfo || isInfoLoading}
				onPay={onPay}
				text={<PayAmountText amount={payAmount} />}
			/>
			<span className="text-center text-muted-foreground text-sm">
				{t("enterprise-cloud.org-settings.billing.tariff.autorenew")}
			</span>
		</BillingCard>
	);
};
