import type { GesCloudPaymentMethod } from "@ext/enterprise-cloud/GesCloudApi";
import t from "@ext/localization/locale/translate";

export const getPaymentMethodTitle = (method: GesCloudPaymentMethod): string => {
	switch (method.type) {
		case "bank_card":
			return method.card ? `${method.card.cardType} •••• ${method.card.last4}` : (method.label ?? "—");
		case "sberbank":
			return "SberPay";
		case "tinkoff_bank":
			return "T-Pay";
		case "alfa_pay":
			return "Alfa Pay";
		case "sbp":
			return t("enterprise-cloud.org-settings.payment-methods.sbp");
		case "other":
			return method.label ?? t("enterprise-cloud.org-settings.payment-methods.other");
	}
};
