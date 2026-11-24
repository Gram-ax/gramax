import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import { type GesErrorCode, toGesErrorCode } from "@ext/enterprise/errors/GesError";
import type { GesCloudApi, GesCloudPaymentMethod, GesCloudSubscription } from "@ext/enterprise-cloud/GesCloudApi";
import { useIsCurrentOrganizationOwner } from "@ext/enterprise-cloud/ui-logic/stores/GesCloudOrganizationStore/useIsCurrentOrganizationOwner";
import t from "@ext/localization/locale/translate";
import type { AlertConfirm } from "@ui-kit/AlertDialog";
import { Badge } from "@ui-kit/Badge";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTriggerButton } from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import type { ComponentProps } from "react";
import type { CancelSubscriptionModal } from "../../components/CancelSubscriptionModal";
import { getPaymentMethodTitle } from "./getPaymentMethodTitle";

interface PaymentMethodRowProps {
	gesCloudApi: GesCloudApi;
	subscription: GesCloudSubscription;
	method: GesCloudPaymentMethod;
	isOnlyMethod: boolean;
	onChanged: () => Promise<void>;
	onError: (code: GesErrorCode | null) => void;
}

export const PaymentMethodRow = ({
	gesCloudApi,
	subscription,
	method,
	isOnlyMethod,
	onChanged,
	onError,
}: PaymentMethodRowProps) => {
	const isOwner = useIsCurrentOrganizationOwner();
	const deletionCancelsSubscription =
		method.isDefault && isOnlyMethod && subscription.plan === "paid" && !subscription.cancelScheduledAt;

	const setDefault = async () => {
		onError(null);
		try {
			await gesCloudApi.setDefaultPaymentMethod(method.id);
			await onChanged();
		} catch (error) {
			onError(toGesErrorCode(error));
		}
	};

	const deleteMethod = async () => {
		onError(null);
		try {
			await gesCloudApi.deletePaymentMethods([method.id]);
			await onChanged();
		} catch (error) {
			onError(toGesErrorCode(error));
		}
	};

	const openConfirmModal = (props: Omit<ComponentProps<typeof AlertConfirm>, "onCancel">) => {
		const modalId = ModalToOpenService.addModal<ComponentProps<typeof AlertConfirm>>(ModalToOpen.AlertConfirm, {
			...props,
			onConfirm: props.onConfirm
				? () => {
						ModalToOpenService.removeModal(modalId);
						props.onConfirm();
					}
				: undefined,
			onCancel: () => ModalToOpenService.removeModal(modalId),
		});
	};

	const openCancelSubscriptionModal = () => {
		const modalId = ModalToOpenService.addModal<ComponentProps<typeof CancelSubscriptionModal>>(
			ModalToOpen.CancelSubscription,
			{
				currentPeriodEnd: subscription.currentPeriodEnd,
				freeSeatsLimit: subscription.seatsInfo.freeSeatsLimit,
				occupiedSeats: subscription.seatsInfo.occupiedSeats,
				onClose: () => ModalToOpenService.removeModal(modalId),
				onConfirm: () => void deleteMethod(),
			},
		);
	};

	const onDelete = () => {
		if (method.isDefault && !isOnlyMethod)
			return openConfirmModal({
				title: t("enterprise-cloud.org-settings.payment-methods.make-another-default.title"),
				description: t("enterprise-cloud.org-settings.payment-methods.make-another-default.description"),
				icon: "alert-circle",
				status: "warning",
				cancelText: t("close"),
			});

		if (deletionCancelsSubscription) return openCancelSubscriptionModal();

		openConfirmModal({
			title: t("enterprise-cloud.org-settings.billing.payment-methods.delete-confirm.title"),
			description: t("enterprise-cloud.org-settings.billing.payment-methods.delete-confirm.description").replace(
				"{method}",
				getPaymentMethodTitle(method),
			),
			icon: "trash",
			status: "error",
			confirmText: t("enterprise-cloud.org-settings.payment-methods.delete"),
			onConfirm: () => void deleteMethod(),
		});
	};

	return (
		<div className="flex items-center gap-4 border-b px-4 py-3">
			<PaymentMethodLogo method={method} />
			<div className="flex min-w-0 flex-1 flex-col">
				<TextOverflowTooltip className="truncate font-medium">
					{getPaymentMethodTitle(method)}
				</TextOverflowTooltip>
				{method.card && (
					<span className="text-muted-foreground text-sm">
						{t("enterprise-cloud.org-settings.billing.payment-methods.expires").replace(
							"{expiry}",
							`${method.card.expiryMonth}/${method.card.expiryYear.slice(-2)}`,
						)}
					</span>
				)}
			</div>
			{method.isDefault && (
				<Badge>{t("enterprise-cloud.org-settings.billing.payment-methods.default-badge")}</Badge>
			)}
			{(isOwner || !deletionCancelsSubscription) && (
				<DropdownMenu>
					<DropdownMenuTriggerButton
						aria-label={t("enterprise-cloud.org-settings.billing.payment-methods.actions").replace(
							"{method}",
							getPaymentMethodTitle(method),
						)}
						className="aspect-square shrink-0 p-0"
						size="sm"
						variant="ghost"
					>
						<Icon className="size-4" icon="ellipsis" />
					</DropdownMenuTriggerButton>
					<DropdownMenuContent align="end">
						{!method.isDefault && (
							<DropdownMenuItem onSelect={() => void setDefault()}>
								{t("enterprise-cloud.org-settings.billing.payment-methods.set-default")}
							</DropdownMenuItem>
						)}
						<DropdownMenuItem onSelect={onDelete} type="danger">
							{t("enterprise-cloud.org-settings.payment-methods.delete")}
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			)}
		</div>
	);
};

const PaymentMethodLogo = ({ method }: { method: GesCloudPaymentMethod }) => (
	<div className="flex h-9 w-12 shrink-0 items-center justify-center rounded-md border px-1 font-semibold text-xs uppercase">
		{method.card ? (
			<TextOverflowTooltip className="truncate">{method.card.cardType}</TextOverflowTooltip>
		) : (
			<Icon icon="wallet" />
		)}
	</div>
);
