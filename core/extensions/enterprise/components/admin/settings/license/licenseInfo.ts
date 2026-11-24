import DateUtils from "@core-ui/utils/dateUtils";

export const formatLicenseExpirationDate = (expirationDate: string): string | null => {
	const date = new Date(expirationDate);
	if (Number.isNaN(date.getTime())) return null;
	return DateUtils.formatDate(date, { dateStyle: "long", timeZone: "UTC" });
};

export const isPerpetualLicense = (expirationDate: string): boolean =>
	new Date(expirationDate).getUTCFullYear() === 9999;

export const getLicenseLimit = ({
	editorCount,
	unlimitedEditors,
}: {
	editorCount?: number;
	unlimitedEditors?: boolean;
}): number | null | undefined => (unlimitedEditors ? null : editorCount);
