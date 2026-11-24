import type { GesCloudSubscription } from "@ext/enterprise-cloud/GesCloudApi";
import { formatCurrency } from "@ext/enterprise-cloud/utils/formatCurrency";
import t from "@ext/localization/locale/translate";
import { Icon } from "@ui-kit/Icon";
import { BillingCard } from "../BillingSection";
import { SeatsUsage } from "./SeatsUsage";

interface FreePlanCardProps {
	subscription: GesCloudSubscription;
}

export const FreePlanCard = ({ subscription }: FreePlanCardProps) => {
	const { freeSeatsLimit, occupiedSeats } = subscription.seatsInfo;

	return (
		<BillingCard className="flex flex-col gap-4 bg-secondary-bg p-4">
			<span className="font-semibold text-base">{t("enterprise-cloud.org-settings.billing.tariff.free")}</span>
			<div className="flex flex-col">
				<span className="font-semibold text-2xl">{formatCurrency(0, subscription.currency)}</span>
				<span className="text-muted-foreground text-sm">
					{t("enterprise-cloud.org-settings.billing.tariff.free-unlimited")}
				</span>
			</div>
			<ul className="flex flex-col gap-2 text-sm">
				<FreePlanFeature
					text={t("enterprise-cloud.org-settings.billing.tariff.free-editors").replace(
						"{count}",
						String(freeSeatsLimit),
					)}
				/>
				<FreePlanFeature text={t("enterprise-cloud.org-settings.billing.tariff.free-no-card")} />
			</ul>
			<SeatsUsage occupied={occupiedSeats} total={freeSeatsLimit} />
		</BillingCard>
	);
};

const FreePlanFeature = ({ text }: { text: string }) => (
	<li className="flex items-center gap-2">
		<Icon icon="check" />
		{text}
	</li>
);
