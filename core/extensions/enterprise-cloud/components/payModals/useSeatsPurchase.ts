import { usePlatform } from "@core-ui/hooks/usePlatform";
import type {
	BillingPeriodCode,
	GesCloudApi,
	GesCloudChangePeriodPaymentInfo,
	GesCloudPaymentInfo,
	PaymentChannelCode,
} from "@ext/enterprise-cloud/GesCloudApi";
import { getAcquiringReturnUrl } from "@ext/enterprise-cloud/utils/getAcquiringReturnUrl";
import t from "@ext/localization/locale/translate";
import { useEffect, useRef, useState } from "react";
import { getPayErrorText } from "./getPayErrorText";
import { openPaymentResult } from "./openPaymentResult";

interface UseSeatsPurchaseParams {
	gesCloudApi: GesCloudApi;
	totalSeatsCount: number;
	billingPeriod?: BillingPeriodCode;
	upgradeToAnnual?: boolean;
	enabled: boolean;
	onPurchased: () => void;
}

export const useSeatsPurchase = ({
	gesCloudApi,
	totalSeatsCount,
	billingPeriod,
	upgradeToAnnual = false,
	enabled,
	onPurchased,
}: UseSeatsPurchaseParams) => {
	const { isTauri } = usePlatform();
	const [paymentInfo, setPaymentInfo] = useState<GesCloudPaymentInfo | null>(null);
	const [annualUpgradeInfo, setAnnualUpgradeInfo] = useState<GesCloudChangePeriodPaymentInfo | null>(null);
	const [isInfoLoading, setIsInfoLoading] = useState(false);
	const [channelInProgress, setChannelInProgress] = useState<PaymentChannelCode | null>(null);
	const [error, setError] = useState<string | null>(null);
	const idempotenceKeyRef = useRef<{ key: string; params: string } | null>(null);

	useEffect(() => {
		if (!enabled || upgradeToAnnual) setPaymentInfo(null);
		if (!enabled || !upgradeToAnnual) setAnnualUpgradeInfo(null);
		if (!enabled) return;

		const abortController = new AbortController();
		setIsInfoLoading(true);
		setError(null);

		const request = upgradeToAnnual
			? gesCloudApi.getChangePeriodPaymentInfo(totalSeatsCount, abortController.signal).then(setAnnualUpgradeInfo)
			: gesCloudApi
					.getPrePurchaseSeatsInfo(totalSeatsCount, billingPeriod, abortController.signal)
					.then(setPaymentInfo);

		request
			.catch(() => {
				if (!abortController.signal.aborted)
					setError(t("enterprise-cloud.org-settings.subscription.payment.load-error"));
			})
			.finally(() => {
				if (!abortController.signal.aborted) setIsInfoLoading(false);
			});

		return () => abortController.abort();
	}, [gesCloudApi, totalSeatsCount, billingPeriod, upgradeToAnnual, enabled]);

	const getIdempotenceKey = (channel: PaymentChannelCode) => {
		const params = `${totalSeatsCount}:${billingPeriod}:${upgradeToAnnual}:${channel}`;
		if (idempotenceKeyRef.current?.params !== params)
			idempotenceKeyRef.current = { key: globalThis.crypto.randomUUID(), params };
		return idempotenceKeyRef.current.key;
	};

	const purchase = (channel: PaymentChannelCode) => {
		const returnUrl = getAcquiringReturnUrl(isTauri);
		if (upgradeToAnnual)
			return gesCloudApi.changeBillingPeriod(getIdempotenceKey(channel), {
				totalSeatsCount,
				returnUrl,
				paymentChannel: channel,
			});
		return gesCloudApi.purchaseSeat(getIdempotenceKey(channel), {
			totalSeatsCount,
			billingPeriod,
			returnUrl,
			paymentChannel: channel,
		});
	};

	const pay = async (channel: PaymentChannelCode) => {
		if (channelInProgress) return;

		setChannelInProgress(channel);
		setError(null);
		try {
			await openPaymentResult(gesCloudApi, isTauri, await purchase(channel));
			onPurchased();
		} catch (e) {
			setError(getPayErrorText(e));
		} finally {
			setChannelInProgress(null);
		}
	};

	return { paymentInfo, annualUpgradeInfo, isInfoLoading, channelInProgress, error, pay };
};
