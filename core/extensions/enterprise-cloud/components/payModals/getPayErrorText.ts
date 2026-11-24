import { PendingPaymentError, SubscriptionCancelScheduledError } from "@ext/enterprise-cloud/GesCloudApi";
import t from "@ext/localization/locale/translate";

export const getPayErrorText = (error: unknown): string => {
	if (error instanceof SubscriptionCancelScheduledError)
		return t("enterprise-cloud.org-settings.subscription.payment.cancel-scheduled-error");
	if (error instanceof PendingPaymentError)
		return error.hasOtherSeatsCount
			? t("enterprise-cloud.org-settings.subscription.payment.pending-other-seats-error")
			: t("enterprise-cloud.org-settings.subscription.payment.pending-payment-error");
	return t("enterprise-cloud.org-settings.subscription.payment.pay-error");
};
