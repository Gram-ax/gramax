import type {
	BillingModeCode,
	BillingPeriodCode,
	GesCloudPaymentInfo,
	GesCloudSubscription,
} from "@ext/enterprise-cloud/GesCloudApi";
import t from "@ext/localization/locale/translate";
import { zodResolver } from "@hookform/resolvers/zod";
import { Form, FormField, FormStack } from "@ui-kit/Form";
import { NumberStepper } from "@ui-kit/NumberStepper";
import { Skeleton } from "@ui-kit/Skeleton";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { formatBillingDate } from "../../utils/formatBillingDate";
import { formatCurrency } from "../../utils/formatCurrency";
import {
	ButtonWithLoadingState,
	OfferAcceptanceNotice,
	PayModalLayout,
	PayModalSummary,
	PayModalSummarySeparator,
	PaymentInfoLoader,
	Row,
} from "./paymentModalComponents";
import { usePayModalState } from "./usePayModalState";
import { useSeatsPurchase } from "./useSeatsPurchase";

interface PurchaseSeatCountFieldProps {
	form: ReturnType<typeof useForm<{ addedSeatsCount?: number }>>;
	seatsCount: number;
	minAddedSeatsCount: number;
	disabled?: boolean;
}

const PurchaseSeatCountField = ({ form, seatsCount, minAddedSeatsCount, disabled }: PurchaseSeatCountFieldProps) => (
	<Form asChild {...form}>
		<form className="flex w-full min-w-0 items-center justify-between gap-4">
			<div className="flex min-w-0 flex-col gap-1">
				<span className="font-medium text-base">
					{t("enterprise-cloud.org-settings.subscription.payment.set-seats-count")}
				</span>
				<span className="truncate text-muted-foreground set-seats-count text-sm">
					{t("enterprise-cloud.org-settings.subscription.payment.new-seats-count").replace(
						"{newSeatsCount}",
						String(seatsCount),
					)}
				</span>
			</div>
			<FormStack className="shrink-0">
				<FormField
					control={({ field }) => (
						<NumberStepper
							disabled={disabled}
							min={minAddedSeatsCount}
							name={field.name}
							onBlur={field.onBlur}
							onChange={field.onChange}
							value={field.value}
						/>
					)}
					labelClassName="sr-only"
					layout="vertical"
					name="addedSeatsCount"
					title={t("enterprise-cloud.org-settings.subscription.payment.set-seats-count")}
				/>
			</FormStack>
		</form>
	</Form>
);

interface PurchaseSeatSummaryProps {
	isLoading?: boolean;
	paymentInfo: GesCloudPaymentInfo;
	addedSeatsCount: number;
}

const PurchaseSeatSummary = ({ isLoading, paymentInfo, addedSeatsCount }: PurchaseSeatSummaryProps) => {
	const totalLabel = paymentInfo.nextChargeAt
		? paymentInfo.billingPeriod === "year"
			? t("enterprise-cloud.org-settings.subscription.payment.yearly")
			: t("enterprise-cloud.org-settings.subscription.payment.monthly")
		: paymentInfo.billingPeriod === "year"
			? t("enterprise-cloud.org-settings.subscription.payment.total-yearly")
			: t("enterprise-cloud.org-settings.subscription.payment.total-monthly");
	const payNowAmount = formatCurrency(paymentInfo.payNowAmount, paymentInfo.currency);
	const periodicPaymentLabel = paymentInfo.nextChargeAt
		? t("enterprise-cloud.org-settings.subscription.payment.periodic-payment-from")
				.replace("{periodicPayment}", totalLabel)
				.replace("{date}", formatBillingDate(paymentInfo.nextChargeAt, "long"))
		: totalLabel;
	const payNowSeatsDescription = paymentInfo.nextChargeAt
		? t("enterprise-cloud.org-settings.subscription.payment.due-now-seats-until-next-charge")
				.replace("{seatsCount}", String(addedSeatsCount))
				.replace("{daysCount}", String(paymentInfo.remainingDays))
				.replace("{date}", formatBillingDate(paymentInfo.nextChargeAt, "long"))
		: `${t("enterprise-cloud.org-settings.subscription.payment.due-now-seats")}`;
	const pricePerSeat = Number(paymentInfo.paymentPerPeriod) / Math.max(paymentInfo.editorsCount, 1);

	return (
		<PayModalSummary>
			<div className="flex flex-col gap-2">
				{isLoading ? (
					<Skeleton className="w-full h-5" />
				) : (
					<Row
						accent="primary"
						label={t("enterprise-cloud.org-settings.subscription.payment.due-today-title")}
						value={payNowAmount}
					/>
				)}
				{isLoading ? (
					<Skeleton className="w-full h-5" />
				) : (
					<Row accent="muted" label={payNowSeatsDescription} />
				)}
			</div>

			<PayModalSummarySeparator />

			<div className="flex flex-col gap-2">
				{isLoading ? (
					<Skeleton className="w-full h-5" />
				) : (
					<Row
						label={periodicPaymentLabel}
						value={formatCurrency(paymentInfo.paymentPerPeriod, paymentInfo.currency)}
					/>
				)}
				{isLoading ? (
					<Skeleton className="w-full h-5" />
				) : (
					<Row
						accent="muted"
						label={`${paymentInfo.editorsCount} × ${formatCurrency(pricePerSeat, paymentInfo.currency)}`}
					/>
				)}
			</div>
		</PayModalSummary>
	);
};

export interface PurchaseSeatPayModalProps {
	minAddedSeatsCount: number;
	currentSeatsCount: number;
	billingPeriod?: BillingPeriodCode;
	billingMode: BillingModeCode;
	subscription: GesCloudSubscription;
	onClose: () => void;
	onSuccess?: () => void;
}

export const PurchaseSeatPayModal = ({
	minAddedSeatsCount,
	currentSeatsCount,
	billingPeriod,
	billingMode,
	subscription,
	onClose,
	onSuccess,
}: PurchaseSeatPayModalProps) => {
	const formSchema = z.object({
		addedSeatsCount: z
			.number()
			.int()
			.positive()
			.gte(
				minAddedSeatsCount,
				t("enterprise-cloud.org-settings.subscription.payment.not-enough-seats-error").replace(
					"{minSeatsCount}",
					String(minAddedSeatsCount),
				),
			)
			.step(1),
	});

	const form = useForm<z.infer<typeof formSchema>>({
		resolver: zodResolver(formSchema),
		mode: "onChange",
		defaultValues: {
			addedSeatsCount: minAddedSeatsCount,
		},
	});

	const { gesCloudApi, open, onOpenChangeHandler } = usePayModalState(onClose);
	const addedSeatsCount = form.watch("addedSeatsCount");
	const seatsCount = currentSeatsCount + addedSeatsCount;
	const { isValid } = form.formState;

	const { paymentInfo, isInfoLoading, channelInProgress, error, pay } = useSeatsPurchase({
		gesCloudApi,
		totalSeatsCount: seatsCount,
		billingPeriod,
		enabled: isValid,
		onPurchased: () => {
			onSuccess?.();
			onClose();
		},
	});

	const paymentDisabled = !paymentInfo || Boolean(channelInProgress) || !isValid || isInfoLoading;
	const isCreatingInvoice = channelInProgress === "bank_transfer";
	const isPayingByCard = channelInProgress === "online_payment";
	const isInitialSubscription = subscription.plan === "free";
	const payNowAmount = paymentInfo ? formatCurrency(paymentInfo.payNowAmount, paymentInfo.currency) : "";
	const payButtonText = t("enterprise-cloud.org-settings.subscription.payment.pay-amount").replace(
		"{amount}",
		payNowAmount,
	);

	return (
		<PayModalLayout
			description={t("enterprise-cloud.org-settings.subscription.payment.description")}
			error={error}
			onOpenChange={onOpenChangeHandler}
			open={open}
			title={t("enterprise-cloud.org-settings.subscription.payment.title")}
		>
			{paymentInfo ? (
				<>
					<PurchaseSeatCountField
						disabled={Boolean(channelInProgress)}
						form={form}
						minAddedSeatsCount={minAddedSeatsCount}
						seatsCount={seatsCount}
					/>
					<PurchaseSeatSummary
						addedSeatsCount={addedSeatsCount}
						isLoading={isInfoLoading}
						paymentInfo={paymentInfo}
					/>
				</>
			) : (
				<PaymentInfoLoader />
			)}

			{billingMode === "legal_entity" ? (
				<div className="flex flex-col gap-2">
					<ButtonWithLoadingState
						disabled={paymentDisabled}
						isLoading={isCreatingInvoice}
						onClick={() => void pay("bank_transfer")}
						text={t("enterprise-cloud.org-settings.subscription.payment.create-invoice")}
						variant="outline"
					/>
					<ButtonWithLoadingState
						disabled={paymentDisabled}
						isLoading={isPayingByCard}
						onClick={() => void pay("online_payment")}
						text={t("enterprise-cloud.org-settings.subscription.payment.pay-by-card")}
						variant="outline"
					/>
				</div>
			) : (
				<>
					<ButtonWithLoadingState
						disabled={paymentDisabled}
						isLoading={isPayingByCard}
						onClick={() => void pay("online_payment")}
						text={payButtonText}
						variant="primary"
					/>
					{paymentInfo && (
						<div className="flex flex-col gap-1 text-muted-foreground text-center text-sm">
							{isInitialSubscription && (
								<span>{t("enterprise-cloud.org-settings.subscription.payment.autorenew-notice")}</span>
							)}
							{!subscription.hasPaymentMethod && (
								<span>
									{t("enterprise-cloud.org-settings.subscription.payment.payment-method-save-notice")}
								</span>
							)}
							<OfferAcceptanceNotice />
						</div>
					)}
				</>
			)}
		</PayModalLayout>
	);
};
