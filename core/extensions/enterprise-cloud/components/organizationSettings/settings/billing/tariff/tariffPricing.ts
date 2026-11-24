import type { BillingPeriodCode, GesCloudTariff } from "@ext/enterprise-cloud/GesCloudApi";

export const findTariff = (tariffs: GesCloudTariff[], billingPeriod: BillingPeriodCode) =>
	tariffs.find((tariff) => tariff.billingPeriod === billingPeriod);

export const getYearlyDiscountPercent = (tariffs: GesCloudTariff[]): number | null => {
	const monthly = findTariff(tariffs, "month");
	const yearly = findTariff(tariffs, "year");
	if (!monthly || !yearly) return null;

	return Math.round((1 - Number(yearly.pricePerMonth) / Number(monthly.pricePerMonth)) * 100);
};
