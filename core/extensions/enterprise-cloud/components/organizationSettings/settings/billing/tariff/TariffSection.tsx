import type {
	GesCloudApi,
	GesCloudPaymentMethod,
	GesCloudSubscription,
	GesCloudTariff,
} from "@ext/enterprise-cloud/GesCloudApi";
import t from "@ext/localization/locale/translate";
import { BillingSection } from "../BillingSection";
import { CompanyPlanOfferCard } from "./CompanyPlanOfferCard";
import { FreePlanCard } from "./FreePlanCard";
import { PaidPlanCard } from "./PaidPlanCard";

interface TariffSectionProps {
	gesCloudApi: GesCloudApi;
	subscription: GesCloudSubscription;
	tariffs: GesCloudTariff[];
	defaultPaymentMethod: GesCloudPaymentMethod | undefined;
	onChanged: () => void;
}

export const TariffSection = ({
	gesCloudApi,
	subscription,
	tariffs,
	defaultPaymentMethod,
	onChanged,
}: TariffSectionProps) => (
	<BillingSection title={t("enterprise-cloud.org-settings.billing.tariff.title")}>
		{subscription.plan === "paid" && subscription.billingPeriod ? (
			<PaidPlanCard
				billingPeriod={subscription.billingPeriod}
				defaultPaymentMethod={defaultPaymentMethod}
				gesCloudApi={gesCloudApi}
				key={subscription.seatsInfo.maxSeats}
				onChanged={onChanged}
				subscription={subscription}
				tariffs={tariffs}
			/>
		) : (
			<div className="grid gap-4 lg:grid-cols-[2fr_3fr]">
				<FreePlanCard subscription={subscription} />
				<CompanyPlanOfferCard
					gesCloudApi={gesCloudApi}
					onChanged={onChanged}
					subscription={subscription}
					tariffs={tariffs}
				/>
			</div>
		)}
	</BillingSection>
);
