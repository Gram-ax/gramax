import type { GesCloudAiWallet, GesCloudApi } from "@ext/enterprise-cloud/GesCloudApi";
import { OFERTA_LINK } from "@ext/enterprise-cloud/logic/billing/OfertaLink";
import { formatCurrency } from "@ext/enterprise-cloud/utils/formatCurrency";
import t from "@ext/localization/locale/translate";
import { Skeleton } from "@ui-kit/Skeleton";
import { useCallback, useEffect, useState } from "react";
import { BillingCard, BillingSection } from "../BillingSection";
import { AiBalanceTopUp } from "./AiBalanceTopUp";

interface AiBalanceSectionProps {
	gesCloudApi: GesCloudApi;
	onPaymentCreated: () => void;
}

export const AiBalanceSection = ({ gesCloudApi, onPaymentCreated }: AiBalanceSectionProps) => {
	const [wallet, setWallet] = useState<GesCloudAiWallet | null>(null);
	const [loadError, setLoadError] = useState<string | null>(null);

	const loadWallet = useCallback(async () => {
		try {
			setWallet(await gesCloudApi.getAiWallet());
		} catch {
			setLoadError(t("enterprise-cloud.org-settings.ai-wallet.load-error"));
		}
	}, [gesCloudApi]);

	useEffect(() => {
		void loadWallet();
	}, [loadWallet]);

	return (
		<BillingSection title={t("enterprise-cloud.org-settings.billing.ai-balance.title")}>
			<BillingCard className="flex flex-wrap items-start justify-between gap-4 p-4">
				<div className="flex flex-col gap-1">
					<span className="text-muted-foreground text-sm">
						{t("enterprise-cloud.org-settings.billing.ai-balance.balance")}
					</span>
					{wallet ? (
						<span className="font-semibold text-3xl">
							{formatCurrency(wallet.balance, wallet.currency)}
						</span>
					) : loadError ? (
						<span className="text-destructive text-sm">{loadError}</span>
					) : (
						<Skeleton className="h-9 w-32" />
					)}
				</div>
				{wallet && (
					<AiBalanceTopUp
						gesCloudApi={gesCloudApi}
						onPaymentCreated={onPaymentCreated}
						onToppedUp={loadWallet}
						wallet={wallet}
					/>
				)}
			</BillingCard>
			<span className="self-end text-right text-muted-foreground text-sm">
				{t("enterprise-cloud.org-settings.billing.offer-acceptance-prefix")}{" "}
				<a className="underline" href={OFERTA_LINK} rel="noreferrer" target="_blank">
					{t("enterprise-cloud.org-settings.subscription.payment.offer")}
				</a>
			</span>
		</BillingSection>
	);
};
