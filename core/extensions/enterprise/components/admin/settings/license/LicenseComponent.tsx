import { cn } from "@core-ui/utils/cn";
import { useAdminNavigation } from "@ext/enterprise/components/admin/contexts/AdminNavigationContext";
import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import type { AdminFieldSettingId } from "@ext/enterprise/components/admin/search/adminSettingsRegistry";
import { TabErrorBlock } from "@ext/enterprise/components/admin/ui-kit/TabErrorBlock";
import { TabInitialLoader } from "@ext/enterprise/components/admin/ui-kit/TabInitialLoader";
import type { LicenseInfo } from "@ext/enterprise/EnterpriseService";
import { toGesErrorCode } from "@ext/enterprise/errors/GesError";
import { Page } from "@ext/enterprise/types/Page";
import { getAdminPageTitle } from "@ext/enterprise/utils/getAdminPageTitle";
import t from "@ext/localization/locale/translate";
import { Icon } from "@ui-kit/Icon";
import { Progress } from "@ui-kit/Progress";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import {
	formatLicenseExpirationDate,
	getLicenseLimit,
	getLicenseUsagePercent,
	isLicenseExpired,
	isLicenseLimitReached,
	isPerpetualLicense,
} from "./licenseInfo";

const LicenseRow = ({ id, title, children }: { id: AdminFieldSettingId; title: string; children: ReactNode }) => (
	<li className="flex items-center justify-between gap-6 py-3" data-setting-id={id}>
		<div className="text-sm font-medium text-primary-fg">{title}</div>
		<div className="flex items-center gap-2 text-sm text-primary-fg">{children}</div>
	</li>
);

const LicenseStatus = ({ isValid }: { isValid: boolean }) => (
	<>
		<Icon
			className={cn("shrink-0", isValid ? "text-status-success-fg" : "text-status-error-fg")}
			icon={isValid ? "circle-check" : "circle-x"}
			size="md"
		/>
		{isValid ? t("enterprise.admin.license.active") : t("enterprise.admin.license.invalid")}
	</>
);

const LicenseUsage = ({ occupied, limit }: { occupied: number; limit: number | null | undefined }) => {
	if (typeof limit !== "number") {
		return (
			<>
				<span className="font-medium tabular-nums">{occupied}</span>
				<span className="text-muted">
					{limit === null
						? t("enterprise.admin.license.unlimited")
						: t("enterprise.admin.license.limit-not-specified")}
				</span>
			</>
		);
	}

	return (
		<>
			<Progress
				className="w-40"
				indicatorClassName={cn(isLicenseLimitReached(occupied, limit) && "bg-status-error")}
				size="sm"
				value={getLicenseUsagePercent(occupied, limit)}
			/>
			<span className="font-medium tabular-nums">
				{occupied} {t("enterprise.admin.license.of")} {limit}
			</span>
		</>
	);
};

const LicenseTransferHint = () => {
	const { navigate } = useAdminNavigation();

	return (
		<p className="mt-3 text-sm text-muted">
			{t("enterprise.admin.license.transfer-before")}{" "}
			<button className="text-link hover:underline" onClick={() => navigate(Page.USERS)} type="button">
				{getAdminPageTitle(Page.USERS)}
			</button>
			{t("enterprise.admin.license.transfer-after")}
		</p>
	);
};

const LicenseComponent = () => {
	const { getLicenseInfo } = useSettings();
	const [info, setInfo] = useState<LicenseInfo>();
	const [error, setError] = useState<unknown>();
	const [loading, setLoading] = useState(true);

	const load = useCallback(async () => {
		setLoading(true);
		setError(undefined);
		try {
			setInfo(await getLicenseInfo());
		} catch (loadError) {
			setError(loadError);
		} finally {
			setLoading(false);
		}
	}, [getLicenseInfo]);

	useEffect(() => {
		void load();
	}, [load]);

	if (loading) return <TabInitialLoader />;
	if (error) return <TabErrorBlock code={toGesErrorCode(error)} onRetry={() => void load()} />;
	if (!info) return null;

	const expirationDate = info.expirationDate
		? isPerpetualLicense(info.expirationDate)
			? t("enterprise.admin.license.perpetual")
			: formatLicenseExpirationDate(info.expirationDate)
		: null;

	return (
		<>
			<ul className="divide-y divide-secondary-border border-y border-secondary-border">
				<LicenseRow id="license.status" title={t("enterprise.admin.license.status")}>
					<LicenseStatus isValid={info.isValid} />
				</LicenseRow>
				<LicenseRow id="license.expiration-date" title={t("enterprise.admin.license.expiration-date")}>
					<span
						className={cn(
							info.expirationDate && isLicenseExpired(info.expirationDate) && "text-status-error-fg",
						)}
					>
						{expirationDate ?? t("enterprise.admin.license.not-specified")}
					</span>
				</LicenseRow>
				<LicenseRow id="license.occupied-editors" title={t("enterprise.admin.license.occupied-editors")}>
					<LicenseUsage limit={getLicenseLimit(info)} occupied={info.occupiedEditors} />
				</LicenseRow>
			</ul>
			<LicenseTransferHint />
		</>
	);
};

export default LicenseComponent;
