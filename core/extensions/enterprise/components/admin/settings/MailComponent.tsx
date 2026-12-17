import useCheck from "@core-ui/hooks/useCheck";
import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { useAlertMessage } from "@ext/enterprise/components/admin/hooks/useAlertMessage";
import { useTabGuard } from "@ext/enterprise/components/admin/hooks/useTabGuard";
import { AdminSettingRow } from "@ext/enterprise/components/admin/ui-kit/AdminSettingRow";
import { SettingsPageLayout } from "@ext/enterprise/components/admin/ui-kit/SettingsPageLayout";
import { toGesErrorCode } from "@ext/enterprise/errors/GesError";
import { getGesErrorBadgeText, getGesErrorTitle, getSaveErrorText } from "@ext/enterprise/errors/getGesErrorText";
import {
	getMailSettingsErrors,
	getMailSettingsTypeErrors,
	type MailField,
	type MailSettings,
	readMailSettings,
} from "@ext/enterprise/logic/mailSettings";
import { Page } from "@ext/enterprise/types/Page";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import t from "@ext/localization/locale/translate";
import { SettingsGroup } from "@ext/settings/components/shared";
import { Input } from "@ui-kit/Input";
import { useCallback, useEffect, useMemo, useState } from "react";
import { MailSmtpStatus } from "./mail/MailSmtpStatus";

const MailComponent = () => {
	const { settings, gesUrl, update, ensureLoaded, isRefreshing, getTabError, isInitialLoading } = useSettings();
	const savedMailSettings = settings?.mail;
	const mailSettings = useMemo(() => readMailSettings(savedMailSettings), [savedMailSettings]);
	const savedTypeErrors = useMemo(() => getMailSettingsTypeErrors(savedMailSettings), [savedMailSettings]);
	const [localSettings, setLocalSettings] = useState<MailSettings>(mailSettings);
	const [typeErrors, setTypeErrors] = useState(savedTypeErrors);
	const [isSaving, setIsSaving] = useState(false);
	const saveError = useAlertMessage();
	const valuesEqual = useCheck(mailSettings, localSettings);
	const isEqual = valuesEqual && typeErrors.length === savedTypeErrors.length;
	const validationErrors = [...new Set([...getMailSettingsErrors(localSettings), ...typeErrors])];
	const hasValidationErrors = validationErrors.length > 0;
	const fieldMessage = (field: MailField) =>
		validationErrors.includes(field) ? (
			<p className="text-sm text-status-error-fg" id={`mail-error-${field}`} role="alert">
				{t(`enterprise.admin.mail.validation.${field}`)}
			</p>
		) : undefined;
	const fieldProps = (field: MailField) => ({
		"aria-invalid": validationErrors.includes(field),
		"aria-describedby": validationErrors.includes(field) ? `mail-error-${field}` : undefined,
	});

	useEffect(() => {
		setLocalSettings(mailSettings);
		setTypeErrors(savedTypeErrors);
	}, [mailSettings, savedTypeErrors]);

	const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
		const { name, value } = e.target;
		const keys = name.split(".");
		const field = keys[keys.length - 1] as MailField;
		setTypeErrors((errors) => errors.filter((error) => error !== field));

		setLocalSettings((prev) => {
			const newSettings: MailSettings = {
				...prev,
				smtp: { ...prev.smtp },
			};

			let current: unknown = newSettings;
			for (let i = 0; i < keys.length - 1; i++) {
				current = current[keys[i]];
			}
			const finalKey = keys[keys.length - 1];
			const finalValue = finalKey === "port" ? Number(value) : value;
			current[finalKey] = finalValue;
			return newSettings;
		});
	};

	const handleSave = useCallback(async () => {
		if (hasValidationErrors) throw new DefaultError(t("enterprise.admin.mail.issues.configuration.hint"));
		saveError.hide();
		setIsSaving(true);
		try {
			await update("mail", localSettings);
			await ensureLoaded("mail", true);
		} catch (e) {
			const code = toGesErrorCode(e);
			saveError.alert(getSaveErrorText(code, gesUrl), getGesErrorTitle(code), getGesErrorBadgeText(code));
		} finally {
			setIsSaving(false);
		}
	}, [localSettings, hasValidationErrors, update, ensureLoaded, saveError.hide, saveError.alert, gesUrl]);

	useTabGuard({
		page: Page.MAIL,
		hasChanges: () => {
			if (isInitialLoading("mail")) {
				return false;
			}
			return !isEqual;
		},
		onSave: handleSave,
		onDiscard: () => {
			setLocalSettings(mailSettings);
			setTypeErrors(savedTypeErrors);
		},
	});

	const tabError = getTabError("mail");

	return (
		<SettingsPageLayout
			contentClassName="space-y-0"
			isInitialLoading={!tabError && isInitialLoading("mail")}
			isRefreshing={isRefreshing("mail")}
			isSaveDisabled={isEqual || isSaving || hasValidationErrors}
			isSaving={isSaving}
			onRetry={() => ensureLoaded("mail", true)}
			onSave={handleSave}
			page={Page.MAIL}
			saveError={saveError}
			tabError={tabError}
		>
			{!isEqual || validationErrors.length ? (
				<p className="pb-6 text-sm text-muted" role="status">
					{t(
						validationErrors.length
							? "enterprise.admin.mail.issues.configuration.hint"
							: "enterprise.admin.mail.save-to-check",
					)}
				</p>
			) : (
				<MailSmtpStatus />
			)}
			<SettingsGroup title={t("enterprise.admin.mail.sender-settings")}>
				<AdminSettingRow
					control={
						<Input
							{...fieldProps("sender")}
							aria-label={t("enterprise.admin.mail.sender-address")}
							id="sender"
							name="sender"
							onChange={handleInputChange}
							placeholder="example@example.com"
							value={localSettings.sender}
						/>
					}
					controlWidth="field"
					id="mail.sender"
					layout="inline"
					message={fieldMessage("sender")}
				/>
			</SettingsGroup>

			<SettingsGroup title={t("enterprise.admin.mail.smtp-settings")}>
				<AdminSettingRow
					control={
						<Input
							{...fieldProps("host")}
							aria-label={t("enterprise.admin.mail.host")}
							id="smtp.host"
							name="smtp.host"
							onChange={handleInputChange}
							placeholder="smtp.example.com"
							value={localSettings.smtp.host}
						/>
					}
					controlWidth="field"
					id="mail.smtp.host"
					layout="inline"
					message={fieldMessage("host")}
				/>
				<AdminSettingRow
					control={
						<Input
							{...fieldProps("port")}
							aria-label={t("enterprise.admin.mail.port")}
							id="smtp.port"
							name="smtp.port"
							onChange={handleInputChange}
							placeholder="587"
							type="number"
							value={localSettings.smtp.port}
						/>
					}
					controlWidth="field"
					id="mail.smtp.port"
					layout="inline"
					message={fieldMessage("port")}
				/>
				<AdminSettingRow
					control={
						<Input
							{...fieldProps("user")}
							aria-label={t("enterprise.admin.mail.login")}
							id="smtp.user"
							name="smtp.user"
							onChange={handleInputChange}
							placeholder="example@example.com"
							value={localSettings.smtp.user}
						/>
					}
					controlWidth="field"
					id="mail.smtp.user"
					layout="inline"
					message={fieldMessage("user")}
				/>
				<AdminSettingRow
					control={
						<Input
							{...fieldProps("password")}
							aria-label={t("enterprise.admin.mail.password")}
							id="smtp.password"
							name="smtp.password"
							onChange={handleInputChange}
							placeholder={t("enterprise.admin.mail.password-placeholder")}
							type="password"
							value={localSettings.smtp.password}
						/>
					}
					controlWidth="field"
					id="mail.smtp.password"
					layout="inline"
					message={fieldMessage("password")}
				/>
			</SettingsGroup>
		</SettingsPageLayout>
	);
};

export default MailComponent;
