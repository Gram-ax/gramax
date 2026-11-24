import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import DateUtils from "@core-ui/utils/dateUtils";
import t, { getCurrentLanguage } from "@ext/localization/locale/translate";
import { Alert, AlertDescription, AlertIcon, AlertTitle } from "@ui-kit/Alert";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogIcon,
	AlertDialogTitle,
} from "@ui-kit/AlertDialog";
import { Icon } from "@ui-kit/Icon";
import { useCallback, useMemo, useState } from "react";
import { type CancelSubscriptionResult, GesCloudApi } from "../../../../GesCloudApi";

interface CancelSubscriptionModalProps {
	currentPeriodEnd: string | null;
	freeSeatsLimit: number;
	occupiedSeats: number;
	onClose: () => void;
	onConfirm?: () => void;
}

export const CancelSubscriptionModal = ({
	currentPeriodEnd,
	freeSeatsLimit,
	occupiedSeats,
	onClose,
	onConfirm,
}: CancelSubscriptionModalProps) => {
	const { url: gesCloudUrl } = PageDataContextService.value.conf.enterpriseCloud;
	const gesCloudApi = useMemo(() => new GesCloudApi(gesCloudUrl), [gesCloudUrl]);

	const [error, setError] = useState<"failed" | Exclude<CancelSubscriptionResult, "canceled"> | null>(null);
	const [isLoading, setIsLoading] = useState(false);

	const formattedCurrentPeriodEnd = DateUtils.getDateFormatter(
		{ year: "numeric", month: "long", day: "numeric" },
		getCurrentLanguage(),
	).format(new Date(currentPeriodEnd));

	const cancelSubscription = useCallback(async () => {
		setIsLoading(true);
		setError(null);
		try {
			const result = await gesCloudApi.cancelSubscription("online_payment");
			if (result !== "canceled") {
				setIsLoading(false);
				setError(result);
				return;
			}
			onConfirm?.();
			onClose();
		} catch {
			setIsLoading(false);
			setError("failed");
		}
	}, [gesCloudApi, onClose, onConfirm]);

	return (
		<AlertDialog open>
			<AlertDialogContent focus="low" overlayBlur overlayType="default" status="error">
				<AlertDialogHeader>
					<AlertDialogIcon icon="alert-circle" />
					<AlertDialogTitle>
						{t("enterprise-cloud.org-settings.billing.cancel-subscription.title")}
					</AlertDialogTitle>
					<AlertDialogDescription
						className="article !bg-transparent"
						dangerouslySetInnerHTML={{
							// biome-ignore lint/style/useNamingConvention: expected
							__html: t("enterprise-cloud.org-settings.billing.cancel-subscription.description")
								.replace("{{currentPeriodEnd}}", formattedCurrentPeriodEnd)
								.replace("{{freeSeatsLimit}}", freeSeatsLimit),
						}}
					/>
					{occupiedSeats > freeSeatsLimit && (
						<AlertDialogDescription
							className="article !bg-transparent"
							dangerouslySetInnerHTML={{
								// biome-ignore lint/style/useNamingConvention: expected
								__html: t(
									"enterprise-cloud.org-settings.billing.cancel-subscription.seats-overflow-warning",
								)
									.replace("{{occupiedSeats}}", occupiedSeats)
									.replace("{{currentPeriodEnd}}", formattedCurrentPeriodEnd)
									.replace("{{freeSeatsLimit}}", freeSeatsLimit)
									.replace("{{freeSeatsLimit}}", freeSeatsLimit),
							}}
						/>
					)}

					<AlertDialogDescription>
						<span
							className="article !bg-transparent"
							dangerouslySetInnerHTML={{
								// biome-ignore lint/style/useNamingConvention: expected
								__html: t(
									"enterprise-cloud.org-settings.billing.cancel-subscription.payment-method-notice",
								),
							}}
						/>
					</AlertDialogDescription>

					{error && (
						<Alert className="lg:col-start-2" focus="high" status="error">
							<AlertIcon icon="circle-alert" />
							<AlertTitle>
								{t("enterprise-cloud.org-settings.billing.cancel-subscription.error.title")}
							</AlertTitle>
							<AlertDescription>
								{t(`enterprise-cloud.org-settings.billing.cancel-subscription.error.${error}`)}
							</AlertDescription>
						</Alert>
					)}
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel disabled={isLoading} onClick={onClose}>
						{t("enterprise-cloud.org-settings.billing.cancel-subscription.close")}
					</AlertDialogCancel>
					{onConfirm && (
						<AlertDialogAction disabled={isLoading} onClick={cancelSubscription}>
							{isLoading && <Icon className="mr-2 h-4 w-4 animate-spin" icon="loader-circle" />}
							{t("enterprise-cloud.org-settings.billing.cancel-subscription.action")}
						</AlertDialogAction>
					)}
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
};
