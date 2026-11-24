import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { FloatingAlert } from "@ext/enterprise/components/admin/ui-kit/FloatingAlert";
import { TabInitialLoader } from "@ext/enterprise/components/admin/ui-kit/TabInitialLoader";
import {
	GesCloudApi,
	type GesCloudPayment,
	type GesCloudPaymentMethod,
	type GesCloudSubscription,
	type GesCloudTariff,
} from "@ext/enterprise-cloud/GesCloudApi";
import t from "@ext/localization/locale/translate";
import { useCallback, useEffect, useMemo, useState } from "react";
import { SubscriptionInactiveAlert } from "../../../SubscriptionInactiveAlert/SubscriptionInactiveAlert";
import { StickyHeader } from "../../components/StickyHeader";
import { AiBalanceSection } from "./aiBalance/AiBalanceSection";
import { PaymentHistorySection } from "./history/PaymentHistorySection";
import { PaymentMethodsSection } from "./paymentMethods/PaymentMethodsSection";
import { TariffSection } from "./tariff/TariffSection";

export type GesCloudBillingComponentProps = {
	subscription: GesCloudSubscription | null;
	refreshSubscription: () => Promise<void>;
};

const GesCloudBillingComponent = ({ subscription, refreshSubscription }: GesCloudBillingComponentProps) => {
	const { url: gesCloudUrl } = PageDataContextService.value.conf.enterpriseCloud;
	const gesCloudApi = useMemo(() => new GesCloudApi(gesCloudUrl), [gesCloudUrl]);

	const [payments, setPayments] = useState<GesCloudPayment[]>([]);
	const [paymentMethods, setPaymentMethods] = useState<GesCloudPaymentMethod[]>([]);
	const [tariffs, setTariffs] = useState<GesCloudTariff[]>([]);
	const [isLoaded, setIsLoaded] = useState(false);
	const [loadError, setLoadError] = useState<string | null>(null);

	const refreshData = useCallback(async () => {
		try {
			const [, paymentsData, paymentMethodsData, tariffsData] = await Promise.all([
				refreshSubscription(),
				gesCloudApi.getPayments(),
				gesCloudApi.getPaymentMethods(),
				gesCloudApi.getTariffs(),
			]);
			setPayments(paymentsData);
			setPaymentMethods(paymentMethodsData);
			setTariffs(tariffsData.tariffs);
		} catch {
			setLoadError(t("enterprise-cloud.org-settings.billing.load-error"));
		} finally {
			setIsLoaded(true);
		}
	}, [gesCloudApi, refreshSubscription]);

	useEffect(() => {
		void refreshData();
	}, [refreshData]);

	const refreshPaymentsAndMethods = useCallback(async () => {
		try {
			const [paymentsData, paymentMethodsData] = await Promise.all([
				gesCloudApi.getPayments(),
				gesCloudApi.getPaymentMethods(),
			]);
			setPayments(paymentsData);
			setPaymentMethods(paymentMethodsData);
		} catch {
			setLoadError(t("enterprise-cloud.org-settings.billing.load-error"));
		}
	}, [gesCloudApi]);

	if (!isLoaded || !subscription) return <TabInitialLoader />;

	const isPaid = subscription.plan === "paid";

	const onChanged = () => void refreshData();

	return (
		<>
			<StickyHeader title={t("enterprise-cloud.org-settings.pages.billing")} />

			<SubscriptionInactiveAlert onRecovered={onChanged} subscriptionInfo={subscription} />
			<FloatingAlert message={loadError} show={Boolean(loadError)} />

			<div className="flex flex-col gap-8">
				<TariffSection
					defaultPaymentMethod={paymentMethods.find((method) => method.isDefault)}
					gesCloudApi={gesCloudApi}
					onChanged={onChanged}
					subscription={subscription}
					tariffs={tariffs}
				/>
				<AiBalanceSection gesCloudApi={gesCloudApi} onPaymentCreated={() => void refreshPaymentsAndMethods()} />
				{(isPaid || paymentMethods.length > 0) && (
					<PaymentMethodsSection
						gesCloudApi={gesCloudApi}
						onChanged={refreshData}
						paymentMethods={paymentMethods}
						subscription={subscription}
					/>
				)}
				{(isPaid || payments.length > 0) && <PaymentHistorySection payments={payments} />}
			</div>
		</>
	);
};

export default GesCloudBillingComponent;
