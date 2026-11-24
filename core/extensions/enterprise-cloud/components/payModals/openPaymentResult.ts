import resolveFrontendModule from "@app/resolveModule/frontend";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import { downloadFile } from "@core-ui/downloadResource";
import { showPopover } from "@core-ui/showPopover";
import type {
	ChangeBillingPeriodResult,
	GesCloudApi,
	PurchaseSeatResult,
	TopUpAiWalletResult,
} from "@ext/enterprise-cloud/GesCloudApi";
import t from "@ext/localization/locale/translate";

export const openPaymentResult = async (
	gesCloudApi: GesCloudApi,
	isTauri: boolean,
	result: PurchaseSeatResult | ChangeBillingPeriodResult | TopUpAiWalletResult,
) => {
	if (result.status === "redirect" && result.redirectUrl) {
		if (isTauri) await resolveFrontendModule("gesCloudOpenAcquiring")(result.redirectUrl);
		else window.open(result.redirectUrl, "_blank");
		return;
	}

	if (result.status === "invoice") {
		const invoice = await gesCloudApi.getInvoicePdf(result.invoiceId);
		downloadFile(invoice.data, MimeTypes.pdf, invoice.fileName);
		return;
	}

	showPopover(t("enterprise-cloud.org-settings.subscription.payment.autopay-success"));
};
