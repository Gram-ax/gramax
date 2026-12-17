import { CancelButton } from "@ext/enterprise/components/admin/ui-kit/CancelButton";
import type { BroadcastPreviewResult } from "@ext/enterprise/notifications/broadcast/types";
import type { useBroadcastForm } from "@ext/enterprise/notifications/broadcast/useBroadcastForm";
import RecipientFields from "@ext/enterprise/notifications/components/RecipientFields";
import type { Subscriber } from "@ext/enterprise/notifications/subscriptions/types";
import t, { pluralFormOf } from "@ext/localization/locale/translate";
import { AlertConfirm } from "@ui-kit/AlertDialog";
import { Button } from "@ui-kit/Button";
import { DialogBody, DialogContent } from "@ui-kit/Dialog";
import { Field } from "@ui-kit/Field";
import { FormHeader } from "@ui-kit/Form";
import { Icon } from "@ui-kit/Icon";
import { Input } from "@ui-kit/Input";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-kit/Popover";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import { SettingsFooter } from "@ui-kit/SettingsWindow";
import { Textarea } from "@ui-kit/Textarea";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { type ReactNode, useEffect, useRef } from "react";
import { BroadcastArticleField } from "./BroadcastArticleField";
import { PublicationWarning } from "./PublicationWarning";
import RecipientsSummary from "./RecipientsSummary";

export type BroadcastForm = ReturnType<typeof useBroadcastForm>;

const BroadcastFormContent = ({
	form,
	catalogPicker,
	catalogSelected,
	onCancel,
	onReviewPublication,
}: {
	form: BroadcastForm;
	catalogPicker?: ReactNode;
	catalogSelected: boolean;
	onCancel: () => void;
	onReviewPublication: () => void;
}) => {
	const { fields, set, errors, preview, submitAttempts } = form;
	const fieldsRef = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (!submitAttempts) return;
		const field = fieldsRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
		field?.scrollIntoView({ block: "center" });
		field?.focus({ preventScroll: true });
	}, [submitAttempts]);
	const pending = catalogSelected && form.loading;
	const warning = form.publicationWarning;
	const catalogReady = catalogSelected && !pending && form.availability.status === "allowed";
	const submit = (
		<Popover
			modal
			onOpenChange={(open) => {
				if (!open) {
					form.dismissPublicationWarning();
					form.dismissIssue();
				}
			}}
			open={catalogReady && (!!warning || !!form.issue)}
		>
			<PopoverTrigger asChild>
				<Button
					aria-busy={form.sending}
					data-testid="broadcast-send"
					disabled={!catalogReady || form.sending || form.tooLong}
					onClick={() => void form.submit()}
				>
					{form.sending && <Icon className="animate-spin" icon="loader-circle" />}
					{t("notifications.broadcast.send")}
				</Button>
			</PopoverTrigger>
			{form.issue && (
				<ComponentVariantProvider variant="glass">
					<PopoverContent
						align="end"
						aria-label={t("notifications.broadcast.title")}
						className="flex w-80 flex-col gap-3 p-3"
						role="alertdialog"
						side="top"
					>
						<p className="max-h-40 overflow-y-auto break-words text-sm">{form.issue.message}</p>
						<Button
							className="self-end"
							onClick={form.issue.retry ? () => void form.submit() : form.dismissIssue}
							size="sm"
							variant="outline"
						>
							{form.issue.retry ? t("try-again") : t("notifications.broadcast.back-to-form")}
						</Button>
					</PopoverContent>
				</ComponentVariantProvider>
			)}
			{warning && (
				<PublicationWarning
					kind={warning}
					onBack={form.dismissPublicationWarning}
					onPublish={onReviewPublication}
					onSend={() => void form.sendPublished()}
				/>
			)}
		</Popover>
	);
	return (
		<>
			<DialogContent className="h-[min(770px,calc(100dvh-2rem))] max-h-none lg:max-h-none" size="M">
				<FormHeader
					description={t("notifications.broadcast.description")}
					icon="megaphone"
					title={t("notifications.broadcast.title")}
				/>
				<DialogBody>
					<div className="flex flex-col" data-testid="broadcast-settings" ref={fieldsRef}>
						{catalogPicker && <div className="py-3">{catalogPicker}</div>}
						{pending && (
							<div aria-label={t("notifications.loading")} className="sr-only" role="status">
								{t("notifications.loading")}
							</div>
						)}
						{catalogSelected && !pending && !catalogReady && (
							<div className="flex flex-col gap-4">
								<p role="status">{form.unavailableReason}</p>
								<Button onClick={() => void form.checkAvailability()} variant="outline">
									{t("try-again")}
								</Button>
							</div>
						)}
						<TooltipProvider>
							<div aria-busy={form.sending} {...(form.sending && { inert: "" })}>
								<BroadcastArticleField disabled={!catalogReady} form={form} />
								<Field
									className="gap-1.5 py-3"
									control={({ id }) => (
										<Input
											aria-invalid={!!errors.title}
											data-testid="broadcast-title"
											disabled={!catalogReady}
											id={id}
											onChange={(event) => set.title(event.target.value)}
											placeholder={t("notifications.broadcast.heading-placeholder")}
											value={fields.title}
										/>
									)}
									description={t("notifications.broadcast.heading-description")}
									error={errors.title}
									layout="vertical"
									required
									title={t("notifications.broadcast.heading")}
								/>
								<Field
									className="gap-1.5 py-3"
									control={({ id }) => (
										<Textarea
											aria-invalid={!!errors.body}
											data-testid="broadcast-text"
											disabled={!catalogReady}
											id={id}
											onChange={(event) => set.body(event.target.value)}
											placeholder={t("notifications.broadcast.text-placeholder")}
											value={fields.body}
										/>
									)}
									description={t("notifications.broadcast.text-description")}
									error={errors.body}
									layout="vertical"
									title={t("notifications.broadcast.text")}
								/>
								<RecipientFields
									disabled={!catalogReady}
									error={errors.groups}
									groups={{
										label: t("notifications.broadcast.groups"),
										value: fields.groups,
										onChange: set.groups,
										search: form.searchGroups,
										description: t("notifications.broadcast.groups-description"),
										getWarning: (group) => groupWarning(group, preview),
									}}
									showDividers={false}
									title={t("notifications.broadcast.to")}
									users={{
										label: t("notifications.broadcast.users"),
										value: fields.users,
										onChange: set.users,
										search: form.searchUsers,
										description: t("notifications.broadcast.users-description"),
									}}
								>
									{(fields.groups.length > 0 || fields.users.length > 0) && (
										<div className="text-xs text-muted">
											<RecipientsSummary loading={form.previewLoading} preview={preview} />
										</div>
									)}
								</RecipientFields>
							</div>
						</TooltipProvider>
					</div>
				</DialogBody>
				<SettingsFooter
					primaryButton={submit}
					secondaryButton={<CancelButton disabled={form.sending} onClick={onCancel} />}
				/>
			</DialogContent>
			{form.confirming !== null && (
				<AlertConfirm
					confirmText={t("notifications.broadcast.confirm-send")}
					description=""
					icon="megaphone"
					onCancel={form.cancelConfirm}
					onConfirm={() => void form.confirmSend()}
					title={t(`notifications.broadcast.confirm.${pluralFormOf(form.confirming)}`, {
						count: form.confirming,
					})}
				/>
			)}
		</>
	);
};

const groupWarning = ({ value }: Subscriber, preview: BroadcastPreviewResult | null): string | undefined => {
	if (preview?.withoutAccess[value]) return t("notifications.subscriptions.no-access");
	if (preview?.groupsWithoutRecipients?.includes(String(value)) ?? preview?.recipients === 0)
		return t("notifications.broadcast.no-group-recipients");
};

export default BroadcastFormContent;
