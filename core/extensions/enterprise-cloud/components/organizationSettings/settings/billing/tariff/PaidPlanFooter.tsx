import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import type { GesCloudPaymentMethod, GesCloudSubscription } from "@ext/enterprise-cloud/GesCloudApi";
import { useIsCurrentOrganizationOwner } from "@ext/enterprise-cloud/ui-logic/stores/GesCloudOrganizationStore/useIsCurrentOrganizationOwner";
import { formatBillingDate } from "@ext/enterprise-cloud/utils/formatBillingDate";
import { formatCurrency } from "@ext/enterprise-cloud/utils/formatCurrency";
import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import { IconTooltip } from "@ui-kit/IconTooltip";
import type { ComponentProps } from "react";
import type { CancelSubscriptionModal } from "../../components/CancelSubscriptionModal";
import { getPaymentMethodTitle } from "../paymentMethods/getPaymentMethodTitle";

interface PaidPlanFooterProps {
	subscription: GesCloudSubscription;
	defaultPaymentMethod: GesCloudPaymentMethod | undefined;
	onChanged: () => void;
}

export const PaidPlanFooter = ({ subscription, defaultPaymentMethod, onChanged }: PaidPlanFooterProps) => {
	const isOwner = useIsCurrentOrganizationOwner();

	const openCancelSubscriptionModal = () => {
		const modalId = ModalToOpenService.addModal<ComponentProps<typeof CancelSubscriptionModal>>(
			ModalToOpen.CancelSubscription,
			{
				currentPeriodEnd: subscription.currentPeriodEnd,
				freeSeatsLimit: subscription.seatsInfo.freeSeatsLimit,
				occupiedSeats: subscription.seatsInfo.occupiedSeats,
				onClose: () => ModalToOpenService.removeModal(modalId),
				onConfirm: onChanged,
			},
		);
	};

	return (
		<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t bg-secondary-bg px-4 py-3 text-muted-foreground text-sm">
			<span className="flex items-center gap-1">{getChargeText(subscription, defaultPaymentMethod)}</span>
			{isOwner && !subscription.cancelScheduledAt && (
				<Button onClick={openCancelSubscriptionModal} size="sm" variant="text">
					{t("enterprise-cloud.org-settings.billing.cancel-subscription.open")}
				</Button>
			)}
		</div>
	);
};

const getChargeText = (subscription: GesCloudSubscription, defaultPaymentMethod: GesCloudPaymentMethod | undefined) => {
	if (subscription.cancelScheduledAt) return t("enterprise-cloud.org-settings.billing.tariff.autorenew-off");

	if (!subscription.nextChargeAt) return null;

	if (subscription.willBecomeFree)
		return (
			<>
				{t("enterprise-cloud.org-settings.billing.tariff.will-become-free").replace(
					"{date}",
					formatBillingDate(subscription.nextChargeAt, "day-month"),
				)}
				<IconTooltip
					content={t("enterprise-cloud.org-settings.billing.will-become-free-tooltip").replace(
						"{freeSeatsLimit}",
						String(subscription.seatsInfo.freeSeatsLimit),
					)}
					icon="info"
				/>
			</>
		);

	const date = formatBillingDate(subscription.nextChargeAt, "long");

	const amount = formatCurrency(subscription.nextChargeAmount, subscription.currency);
	if (!defaultPaymentMethod)
		return t("enterprise-cloud.org-settings.billing.tariff.next-charge-without-method")
			.replace("{date}", date)
			.replace("{amount}", amount);

	return t("enterprise-cloud.org-settings.billing.tariff.next-charge-with-method")
		.replace("{date}", date)
		.replace("{amount}", amount)
		.replace("{method}", getPaymentMethodTitle(defaultPaymentMethod));
};
