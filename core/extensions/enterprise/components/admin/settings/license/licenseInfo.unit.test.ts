import {
	formatLicenseExpirationDate,
	getLicenseLimit,
	getLicenseUsagePercent,
	isLicenseExpired,
	isLicenseLimitReached,
	isPerpetualLicense,
} from "./licenseInfo";

describe("license info presentation", () => {
	it("formats expiration date without a time component", () => {
		const DateTimeFormat = Intl.DateTimeFormat;
		const formatter = jest
			.spyOn(Intl, "DateTimeFormat")
			.mockImplementation((locale, options) => new DateTimeFormat(locale ?? "ru-RU", options));
		try {
			expect(formatLicenseExpirationDate("2027-08-31T00:00:00.000Z")).toBe("31 августа 2027 г.");
		} finally {
			formatter.mockRestore();
		}
	});

	it("uses no numeric limit for an unlimited license", () => {
		expect(getLicenseLimit({ editorCount: 25, unlimitedEditors: true })).toBeNull();
	});

	it("uses editor count for a limited license", () => {
		expect(getLicenseLimit({ editorCount: 25, unlimitedEditors: false })).toBe(25);
	});

	it("keeps a missing editor limit distinct from zero", () => {
		expect(getLicenseLimit({ unlimitedEditors: false })).toBeUndefined();
	});

	it("returns no date for malformed expiration values", () => {
		expect(formatLicenseExpirationDate("not-a-date")).toBeNull();
	});

	it("treats a license expiring in year 9999 as perpetual", () => {
		expect(isPerpetualLicense("9999-12-31T00:00:00.000Z")).toBe(true);
	});

	it("does not treat a regular expiration date as perpetual", () => {
		expect(isPerpetualLicense("2027-08-31T00:00:00.000Z")).toBe(false);
	});

	describe("expiration", () => {
		const now = new Date("2026-11-03T00:00:00.000Z");

		it("marks a date in the past as expired", () => {
			expect(isLicenseExpired("2026-10-01T00:00:00.000Z", now)).toBe(true);
		});

		it("does not mark a date in the future as expired", () => {
			expect(isLicenseExpired("2027-08-31T00:00:00.000Z", now)).toBe(false);
		});

		it("never marks a perpetual license as expired", () => {
			expect(isLicenseExpired("9999-12-31T00:00:00.000Z", now)).toBe(false);
		});

		it("does not mark a malformed date as expired", () => {
			expect(isLicenseExpired("not-a-date", now)).toBe(false);
		});
	});

	describe("usage", () => {
		it("shows the share of licenses in use", () => {
			expect(getLicenseUsagePercent(30, 100)).toBe(30);
		});

		it("stays within the bar when more licenses are in use than the limit allows", () => {
			expect(getLicenseUsagePercent(120, 100)).toBe(100);
		});

		it("shows a full bar for a limit of zero", () => {
			expect(getLicenseUsagePercent(0, 0)).toBe(100);
		});

		it("reaches the limit when every license is in use", () => {
			expect(isLicenseLimitReached(100, 100)).toBe(true);
		});

		it("does not reach the limit while a license is free", () => {
			expect(isLicenseLimitReached(99, 100)).toBe(false);
		});
	});
});
