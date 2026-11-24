import { cn } from "@core-ui/utils/cn";
import type { GesCloudPayment, SubscriptionPlanCode } from "@ext/enterprise-cloud/GesCloudApi";
import { formatBillingDate } from "@ext/enterprise-cloud/utils/formatBillingDate";
import { formatCurrency } from "@ext/enterprise-cloud/utils/formatCurrency";
import t, { pluralize } from "@ext/localization/locale/translate";
import { BillingCard, BillingSection } from "../BillingSection";

const getPaymentKindLabel = (kind: string): string => {
	switch (kind) {
		case "seat_purchase":
			return t("enterprise-cloud.org-settings.billing.payments.kinds.seat_purchase");
		case "subscription_renewal":
			return t("enterprise-cloud.org-settings.billing.payments.kinds.subscription_renewal");
		case "subscription_recovery":
			return t("enterprise-cloud.org-settings.billing.payments.kinds.subscription_recovery");
		case "ai_wallet_topup":
			return t("enterprise-cloud.org-settings.billing.payments.kinds.ai_wallet_topup");
		case "plan_upgrade":
			return t("enterprise-cloud.org-settings.billing.payments.kinds.plan_upgrade");
		default:
			return kind;
	}
};

const getPlanName = (plan: SubscriptionPlanCode): string =>
	plan === "paid"
		? t("enterprise-cloud.org-settings.billing.tariff.company")
		: t("enterprise-cloud.org-settings.billing.tariff.free");

const formatSeats = (seats: number): string =>
	pluralize(seats, {
		one: t("enterprise-cloud.org-settings.billing.payments.seats.one"),
		few: t("enterprise-cloud.org-settings.billing.payments.seats.few"),
		many: t("enterprise-cloud.org-settings.billing.payments.seats.many"),
	});

const getPaymentTitle = ({ kind, details }: GesCloudPayment): string => {
	switch (details?.type) {
		case "subscription":
			return t("enterprise-cloud.org-settings.billing.payments.subscription")
				.replace("{plan}", getPlanName(details.plan))
				.replace("{seats}", formatSeats(details.seats))
				.replace(
					"{period}",
					details.billingPeriod === "year"
						? t("enterprise-cloud.org-settings.billing.payments.periods.year")
						: t("enterprise-cloud.org-settings.billing.payments.periods.month"),
				);
		case "seat_addition":
			return t("enterprise-cloud.org-settings.billing.payments.seat-addition")
				.replace("{plan}", getPlanName(details.plan))
				.replace("{seats}", formatSeats(details.addedSeats));
		default:
			return getPaymentKindLabel(kind);
	}
};

const getPaymentStatusLabel = (status: string): string => {
	switch (status) {
		case "pending":
			return t("enterprise-cloud.org-settings.billing.payments.statuses.pending");
		case "succeeded":
			return t("enterprise-cloud.org-settings.billing.payments.statuses.succeeded");
		case "canceled":
			return t("enterprise-cloud.org-settings.billing.payments.statuses.canceled");
		default:
			return status;
	}
};

const statusDotClassName: Record<string, string> = {
	succeeded: "bg-primary-fg",
	pending: "bg-status-warning",
	canceled: "bg-status-error",
};

export const PaymentHistorySection = ({ payments }: { payments: GesCloudPayment[] }) => (
	<BillingSection title={t("enterprise-cloud.org-settings.billing.payments.title")}>
		<BillingCard>
			{payments.length === 0 ? (
				<div className="px-4 py-3 text-muted-foreground text-sm">
					{t("enterprise-cloud.org-settings.billing.payments.empty")}
				</div>
			) : (
				payments.map((payment, index) => (
					<div
						className="grid grid-cols-[8rem_1fr_auto_8rem] items-center gap-4 border-b px-4 py-3 text-sm last:border-b-0"
						// biome-ignore lint/suspicious/noArrayIndexKey: payments have no id and the list is replaced as a whole
						key={`${payment.date}-${index}`}
					>
						<span className="text-muted-foreground">{formatBillingDate(payment.date, "short")}</span>
						<span>{getPaymentTitle(payment)}</span>
						<span className="text-right font-medium">
							{formatCurrency(payment.amount, payment.currency)}
						</span>
						<span className="flex items-center justify-end gap-2 text-muted-foreground">
							<span
								className={cn(
									"size-1.5 rounded-full bg-muted-foreground",
									statusDotClassName[payment.status],
								)}
							/>
							{getPaymentStatusLabel(payment.status)}
						</span>
					</div>
				))
			)}
		</BillingCard>
	</BillingSection>
);
