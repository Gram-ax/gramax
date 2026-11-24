import resolveFrontendModule from "@app/resolveModule/frontend";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { FloatingAlert } from "@ext/enterprise/components/admin/ui-kit/FloatingAlert";
import { GesErrorAlert } from "@ext/enterprise/components/admin/ui-kit/GesErrorAlert";
import { type GesErrorCode, toGesErrorCode } from "@ext/enterprise/errors/GesError";
import type { GesCloudApi, GesCloudPaymentMethod, GesCloudSubscription } from "@ext/enterprise-cloud/GesCloudApi";
import { getAcquiringReturnUrl } from "@ext/enterprise-cloud/utils/getAcquiringReturnUrl";
import t from "@ext/localization/locale/translate";
import type { AlertConfirm } from "@ui-kit/AlertDialog";
import { Button } from "@ui-kit/Button";
import { Icon } from "@ui-kit/Icon";
import { type ComponentProps, useState } from "react";
import { BillingCard, BillingSection } from "../BillingSection";
import { PaymentMethodRow } from "./PaymentMethodRow";

interface PaymentMethodsSectionProps {
	gesCloudApi: GesCloudApi;
	subscription: GesCloudSubscription;
	paymentMethods: GesCloudPaymentMethod[];
	onChanged: () => Promise<void>;
}

export const PaymentMethodsSection = ({
	gesCloudApi,
	subscription,
	paymentMethods,
	onChanged,
}: PaymentMethodsSectionProps) => {
	const { url: gesCloudUrl } = PageDataContextService.value.conf.enterpriseCloud;
	const { isTauri } = usePlatform();
	const [isBinding, setIsBinding] = useState(false);
	const [isBindingDeclined, setIsBindingDeclined] = useState(false);
	const [actionError, setActionError] = useState<GesErrorCode | null>(null);

	const bindPaymentMethod = async () => {
		setIsBinding(true);
		setActionError(null);
		setIsBindingDeclined(false);
		try {
			const result = await gesCloudApi.bindPaymentMethod(globalThis.crypto.randomUUID(), {
				returnUrl: getAcquiringReturnUrl(isTauri),
			});
			if (!isTauri) {
				window.open(result.confirmationUrl, "_blank");
				return;
			}

			await resolveFrontendModule("gesCloudOpenAcquiring")(result.confirmationUrl);
			const bindingStatus = await gesCloudApi.getPaymentMethodBindingStatus();
			await onChanged();
			if (bindingStatus === "inactive") setIsBindingDeclined(true);
		} catch (error) {
			setActionError(toGesErrorCode(error));
		} finally {
			setIsBinding(false);
		}
	};

	const openAddConfirmModal = () => {
		const modalId = ModalToOpenService.addModal<ComponentProps<typeof AlertConfirm>>(ModalToOpen.AlertConfirm, {
			title: t("enterprise-cloud.org-settings.payment-methods.add-confirm.title"),
			description: (
				<>
					<p>{t("enterprise-cloud.org-settings.payment-methods.add-confirm.description")}</p>
					<p className="mt-2">
						{t("enterprise-cloud.org-settings.subscription.payment.payment-method-save-notice")}
					</p>
				</>
			),
			icon: "credit-card",
			onConfirm: () => {
				ModalToOpenService.removeModal(modalId);
				void bindPaymentMethod();
			},
			onCancel: () => ModalToOpenService.removeModal(modalId),
		});
	};

	return (
		<BillingSection title={t("enterprise-cloud.org-settings.billing.payment-methods.title")}>
			<GesErrorAlert code={actionError} serverUrl={gesCloudUrl} />
			<FloatingAlert
				message={t("enterprise-cloud.org-settings.payment-methods.bind-error")}
				show={isBindingDeclined}
			/>
			{paymentMethods.length === 0 ? (
				<NoPaymentMethodCard disabled={isBinding} onBind={openAddConfirmModal} />
			) : (
				<>
					<BillingCard>
						{paymentMethods.map((method) => (
							<PaymentMethodRow
								gesCloudApi={gesCloudApi}
								isOnlyMethod={paymentMethods.length === 1}
								key={method.id}
								method={method}
								onChanged={onChanged}
								onError={setActionError}
								subscription={subscription}
							/>
						))}
						<div className="bg-secondary-bg px-4 py-3">
							<Button disabled={isBinding} onClick={openAddConfirmModal} startIcon="plus" variant="text">
								{t("enterprise-cloud.org-settings.billing.payment-methods.add-card")}
							</Button>
						</div>
					</BillingCard>
					<span className="text-muted-foreground text-sm">
						{t("enterprise-cloud.org-settings.billing.payment-methods.default-notice")}
					</span>
				</>
			)}
		</BillingSection>
	);
};

const NoPaymentMethodCard = ({ disabled, onBind }: { disabled: boolean; onBind: () => void }) => (
	<BillingCard className="flex items-center gap-4 p-4">
		<div className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-secondary-bg">
			<Icon className="size-5" icon="credit-card" />
		</div>
		<div className="flex min-w-0 flex-1 flex-col">
			<span className="font-medium">
				{t("enterprise-cloud.org-settings.billing.payment-methods.empty.title")}
			</span>
			<span className="text-muted-foreground text-sm">
				{t("enterprise-cloud.org-settings.billing.payment-methods.empty.description")}
			</span>
		</div>
		<Button disabled={disabled} onClick={onBind} variant="outline">
			{t("enterprise-cloud.org-settings.billing.payment-methods.empty.bind")}
		</Button>
	</BillingCard>
);
