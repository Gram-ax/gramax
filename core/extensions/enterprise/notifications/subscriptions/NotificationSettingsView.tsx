import type { NotificationSettingsModalProps } from "@ext/enterprise/components/NotificationSettingsModal";
import SubscriptionSubscribers from "@ext/enterprise/notifications/subscriptions/SubscriptionSubscribers";
import {
	hasSubscriptionChanges,
	type useSubscriptionSettings,
} from "@ext/enterprise/notifications/subscriptions/useSubscriptionSettings";
import { useNotificationLoading } from "@ext/enterprise/notifications/useNotificationLoading";
import t from "@ext/localization/locale/translate";
import { SettingsEmptyState, settingsRowClassName } from "@ext/settings/components/shared";
import { Alert, AlertButton, AlertDescription, AlertIcon } from "@ui-kit/Alert";
import { Button } from "@ui-kit/Button";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeaderTemplate } from "@ui-kit/Dialog";
import { FormStack } from "@ui-kit/Form";
import { SettingsFooter, SettingsSection } from "@ui-kit/SettingsWindow";
import { Skeleton } from "@ui-kit/Skeleton";
import { SwitchField } from "@ui-kit/Switch";
import type { ReactNode } from "react";
import { NotificationSettingsSkeleton } from "./NotificationSettingsSkeleton";
import type { ObjectNotificationTab } from "./objectNotificationsTab";
import { openNotificationSettings, openPersonalNotificationSettings } from "./openNotificationSettings";
import type { SubscriptionSettings } from "./types";

const joinList = (items: string[]) => {
	if (items.length <= 1) return items[0] ?? "";
	return `${items.slice(0, -1).join(", ")}${t("notifications.subscriptions.via-multiple-and")}${items.at(-1)}`;
};

const formatViaSources = (sources: SubscriptionSettings["via"]) =>
	joinList(
		sources.map((source) => {
			if (source.kind === "catalog") return t("notifications.subscriptions.via-multiple-catalog");
			if (source.kind === "group")
				return t("notifications.subscriptions.via-multiple-group", { name: source.title });
			return source.title
				? t("notifications.subscriptions.via-multiple-section", { name: source.title })
				: t("notifications.subscriptions.via-multiple-parent-section");
		}),
	);

type Props = ReturnType<typeof useSubscriptionSettings> &
	NotificationSettingsModalProps & {
		canManageSubscribers: boolean;
		embeddedSaveButton?: ReactNode;
		section?: ObjectNotificationTab;
	};

export const NotificationSettingsView = ({
	initialIsOpen = true,
	onClose,
	onNavigateToParent,
	settings,
	selection,
	setSelection,
	loading,
	loadFailed,
	databaseNotConfigured,
	saving,
	save,
	search,
	preview,
	retry,
	notifyError,
	canManageSubscribers,
	embeddedSaveButton,
	section = "notifications",
}: Props) => {
	const { showSkeleton, pending } = useNotificationLoading(loading);
	const showSubscribers = section === "notificationSubscribers";
	const sectionTitle = t(
		showSubscribers ? "notifications.subscriptions.subscribers" : "notifications.subscriptions.my-subscription",
	);
	const parentSources = settings?.via.filter((source) => source.kind !== "group") ?? [];
	const activeDirectGroups = settings?.via.filter((source) => source.kind === "group") ?? [];
	const activeSources = [...parentSources, ...activeDirectGroups];
	const inherited =
		parentSources.some((source) => source.path !== settings?.target.path) || activeDirectGroups.length > 0;
	const canShowVia = Boolean(settings?.mainBranch && settings?.legacyImported);
	const disabled = loadFailed || saving || !settings?.mainBranch || !settings.legacyImported;

	const description = showSubscribers
		? t(`notifications.subscriptions.subscribers-${settings?.target.nodeKind ?? "catalog"}-description`)
		: t("notifications.subscriptions.my-subscription-summary");
	const unavailable = !pending && (loadFailed || !settings || !selection);
	const fields = pending ? (
		<div aria-label={t("notifications.loading")} role="status">
			{showSkeleton && <NotificationSettingsSkeleton showSubscribers={showSubscribers} />}
		</div>
	) : loadFailed || !settings || !selection ? (
		<SettingsEmptyState
			action={
				databaseNotConfigured
					? undefined
					: { label: t("settings-empty.retry"), onClick: retry, icon: "rotate-ccw" }
			}
			className="h-auto min-h-fit py-4"
			description={t(
				databaseNotConfigured
					? "notifications.subscriptions.database-description"
					: "notifications.subscriptions.unavailable-description",
			)}
			icon="circle-alert"
			opticalCenter={false}
			title={t(
				databaseNotConfigured
					? "notifications.subscriptions.database-title"
					: "notifications.subscriptions.unavailable",
			)}
		/>
	) : (
		<FormStack className="gap-4">
			{!settings.mainBranch ? (
				<Alert focus="low" role="alert" status="warning">
					<AlertIcon icon="circle-alert" />
					<AlertDescription>{t("notifications.subscriptions.no-main-branch")}</AlertDescription>
				</Alert>
			) : !settings.legacyImported ? (
				<p className="text-sm">{t("notifications.subscriptions.legacy-import-pending")}</p>
			) : (
				settings.currentBranch !== settings.mainBranch && (
					<p className="text-sm text-muted-foreground">
						{t("notifications.subscriptions.other-branch", { branch: settings.mainBranch })}
					</p>
				)
			)}
			{showSubscribers ? (
				canManageSubscribers && settings.canManage ? (
					<SubscriptionSubscribers
						canManageGroups={settings.canManageGroups !== false}
						disabled={disabled}
						nodeKind={settings.target.nodeKind}
						onChange={(subscribers) => {
							void preview(subscribers);
						}}
						search={search}
						value={selection.subscribers || []}
					/>
				) : (
					<SettingsEmptyState
						className="h-auto min-h-fit py-4"
						description={t("notifications.subscriptions.subscribers-no-access-description")}
						icon="circle-alert"
						opticalCenter={false}
						title={t("notifications.subscriptions.subscribers-no-access")}
					/>
				)
			) : (
				<>
					<div>
						<div className={settingsRowClassName}>
							<SwitchField
								alignment="right"
								aria-label={t("notifications.subscriptions.receive")}
								checked={inherited || selection.enabled}
								className="justify-between"
								description={t(
									`notifications.subscriptions.receive-${settings.target.nodeKind}-description`,
								)}
								disabled={disabled || inherited}
								id="subscription-enabled"
								label={t("notifications.subscriptions.receive")}
								onCheckedChange={(enabled) => setSelection({ ...selection, enabled })}
								size="sm"
							/>
						</div>
						<div className={settingsRowClassName}>
							<SwitchField
								alignment="right"
								aria-label={t("notifications.subscriptions.include-comments")}
								checked={selection.includeComments}
								className="justify-between"
								description={t("notifications.subscriptions.comments-description")}
								disabled={disabled || inherited || !selection.enabled}
								id="subscription-comments"
								label={t("notifications.subscriptions.include-comments")}
								onCheckedChange={(value) =>
									setSelection({ ...selection, includeComments: value === true })
								}
								size="sm"
							/>
						</div>
					</div>
					{canShowVia && activeSources.length === 1 && (
						<Alert
							focus="low"
							key={`${activeSources[0].kind}:${activeSources[0].path}:${activeSources[0].title}`}
							status="info"
						>
							<AlertIcon icon="info" />
							<AlertDescription>
								{activeSources[0].kind === "group"
									? t("notifications.subscriptions.via-group", { name: activeSources[0].title })
									: t(`notifications.subscriptions.via-${activeSources[0].kind}`)}
							</AlertDescription>
							{activeSources[0].kind !== "group" && (
								<AlertButton
									onClick={() => {
										const path = activeSources[0].refPath || "";
										if (onNavigateToParent) onNavigateToParent(path);
										else openNotificationSettings(path, retry);
									}}
									type="button"
								>
									{t("notifications.subscriptions.manage-parent")}
								</AlertButton>
							)}
						</Alert>
					)}
					{canShowVia && activeSources.length > 1 && (
						<Alert focus="low" key="inherited-multiple" status="info">
							<AlertIcon icon="info" />
							<AlertDescription>
								{parentSources.length === 0
									? t("notifications.subscriptions.via-groups", {
											groups: joinList(
												activeDirectGroups.map((source) =>
													t("notifications.subscriptions.via-group-name", {
														name: source.title,
													}),
												),
											),
										})
									: t("notifications.subscriptions.via-multiple", {
											sources: formatViaSources(activeSources),
										})}
							</AlertDescription>
							{parentSources.length > 0 && (
								<AlertButton onClick={() => openPersonalNotificationSettings(retry)} type="button">
									{t("notifications.subscriptions.manage-parents")}
								</AlertButton>
							)}
						</Alert>
					)}
				</>
			)}
		</FormStack>
	);

	if (embeddedSaveButton)
		return (
			<>
				<SettingsSection description={description} stackClassName="flex-1" title={sectionTitle}>
					<div aria-busy={pending} className="flex flex-1 flex-col">
						{fields}
					</div>
				</SettingsSection>
				<SettingsFooter primaryButton={embeddedSaveButton} />
			</>
		);

	return (
		<Dialog
			onOpenChange={(open) => {
				if (!open && !saving) onClose?.();
			}}
			open={initialIsOpen}
		>
			<DialogContent size="M" style={{ maxWidth: "520px", height: "min(380px, calc(100dvh - 44px))" }}>
				<DialogHeaderTemplate
					description={pending ? showSkeleton && <Skeleton aria-hidden className="h-5 w-3/5" /> : description}
					title={sectionTitle}
				/>
				<DialogBody
					aria-busy={pending}
					className={
						unavailable ? "flex flex-1 flex-col [&>div]:flex [&>div]:flex-1 [&>div]:flex-col" : undefined
					}
				>
					{fields}
				</DialogBody>
				<DialogFooter className="flex flex-wrap justify-between gap-2">
					<div className="ml-auto flex gap-2">
						<Button disabled={saving} onClick={onClose} variant="outline">
							{t("cancel")}
						</Button>
						<Button
							disabled={pending || disabled || !hasSubscriptionChanges(settings, selection)}
							onClick={() => {
								void save()
									.then((saved) => {
										if (saved) onClose?.();
									})
									.catch(notifyError);
							}}
						>
							{t("save")}
						</Button>
					</div>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
};
