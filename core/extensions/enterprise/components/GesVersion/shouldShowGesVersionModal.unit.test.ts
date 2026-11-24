import {
	parseVersion,
	shouldShowGesVersionModal,
} from "@ext/enterprise/components/GesVersion/shouldShowGesVersionModal";

describe("parseVersion", () => {
	it("splits the version into core and prerelease", () => {
		expect(parseVersion("1.2.3")).toEqual({ core: "1.2.3", prerelease: "" });
		expect(parseVersion(" v1.2.3 ")).toEqual({ core: "1.2.3", prerelease: "" });
		expect(parseVersion("2026.10.31-tauri.45")).toEqual({ core: "2026.10.31", prerelease: "tauri.45" });
		expect(parseVersion("2026.10.31-45")).toEqual({ core: "2026.10.31", prerelease: "45" });
		expect(parseVersion("1.2.3+build.7")).toEqual({ core: "1.2.3", prerelease: "" });
	});

	it("returns null when the string is not a version", () => {
		expect(parseVersion(undefined)).toBeNull();
		expect(parseVersion(null)).toBeNull();
		expect(parseVersion("")).toBeNull();
		expect(parseVersion("nightly")).toBeNull();
	});
});

describe("shouldShowGesVersionModal", () => {
	const releaseBuild = { activeGesUrl: "https://ges.example.com", isProduction: true, isRelease: true };

	it("does not show when not connected to GES", () => {
		const input = { ...releaseBuild, gesVersion: "1.0.0", appVersion: "2.0.0" };
		expect(shouldShowGesVersionModal({ ...input, activeGesUrl: null })).toBe(false);
		expect(shouldShowGesVersionModal({ ...input, activeGesUrl: undefined })).toBe(false);
	});

	it("does not show when GES version is unknown (unreachable / unparseable)", () => {
		const input = { ...releaseBuild, appVersion: "2.0.0" };
		expect(shouldShowGesVersionModal({ ...input, gesVersion: null })).toBe(false);
		expect(shouldShowGesVersionModal({ ...input, gesVersion: "" })).toBe(false);
		expect(shouldShowGesVersionModal({ ...input, gesVersion: "unknown" })).toBe(false);
	});

	it("does not show while the installed app version is unknown", () => {
		expect(shouldShowGesVersionModal({ ...releaseBuild, gesVersion: "1.0.0", appVersion: null })).toBe(false);
	});

	it("does not show when the GES was built without a version", () => {
		expect(shouldShowGesVersionModal({ ...releaseBuild, gesVersion: "0.0.0", appVersion: "2026.9.1" })).toBe(false);
	});

	describe("which builds are held to the GES version", () => {
		const diverging = {
			activeGesUrl: "https://ges.example.com",
			gesVersion: "2026.9.30-60",
			appVersion: "2026.10.6-mac-silicon.312",
		};

		it("shows in a production release build", () => {
			expect(shouldShowGesVersionModal({ ...diverging, isProduction: true, isRelease: true })).toBe(true);
		});

		it("does not show in a nightly build from develop, even when versions diverge", () => {
			expect(shouldShowGesVersionModal({ ...diverging, isProduction: true, isRelease: false })).toBe(false);
			expect(shouldShowGesVersionModal({ ...diverging, isProduction: true, isRelease: undefined })).toBe(false);
		});

		it("does not show in a non-production build, even one made for a release branch", () => {
			expect(shouldShowGesVersionModal({ ...diverging, isProduction: false, isRelease: true })).toBe(false);
			expect(shouldShowGesVersionModal({ ...diverging, isProduction: undefined, isRelease: true })).toBe(false);
		});
	});

	describe("version comparison in a release build", () => {
		const compare = (gesVersion: string, appVersion: string) =>
			shouldShowGesVersionModal({ ...releaseBuild, gesVersion, appVersion });

		it("does not show when the versions are equal", () => {
			expect(compare("1.2.3", "1.2.3")).toBe(false);
			expect(compare("2026.10.31-45", "2026.10.31-tauri.45")).toBe(false);
			expect(compare("2026.10.6-45", "2026.10.6-win.45")).toBe(false);
		});

		it("shows when the release months differ, whichever is newer", () => {
			expect(compare("2026.9.30-60", "2026.10.6-win.45")).toBe(true);
			expect(compare("2026.10.6-45", "2026.9.30-win.60")).toBe(true);
			expect(compare("2025.12.20-10", "2026.1.5-win.10")).toBe(true);
			expect(compare("2026.1.5-10", "2025.12.20-win.10")).toBe(true);
		});

		it("shows when the release is the same but the app is older by day", () => {
			expect(compare("2026.10.20-45", "2026.10.6-win.45")).toBe(true);
		});

		it("does not show when the release is the same and the app is newer by day", () => {
			expect(compare("2026.10.6-45", "2026.10.20-win.45")).toBe(false);
		});

		it("shows when the day is the same and the app has a lower build number", () => {
			expect(compare("2026.10.31-45", "2026.10.31-tauri.40")).toBe(true);
		});

		it("does not show when the day is the same and the app has a higher build number", () => {
			expect(compare("2026.10.31-40", "2026.10.31-tauri.45")).toBe(false);
		});

		it("compares build numbers as numbers", () => {
			expect(compare("2026.10.6-10", "2026.10.6-win.9")).toBe(true);
			expect(compare("2026.10.6-9", "2026.10.6-win.10")).toBe(false);
		});

		it("lets the day outrank the build number", () => {
			expect(compare("2026.10.6-90", "2026.10.20-win.5")).toBe(false);
			expect(compare("2026.10.20-5", "2026.10.6-win.90")).toBe(true);
		});

		it("does not show when a build number cannot be ordered", () => {
			expect(compare("2026.10.6-rc1", "2026.10.6-win.45")).toBe(false);
			expect(compare("2026.10.6-45", "2026.10.6-win.rc1")).toBe(false);
		});

		it("shows on a plain version change of another release in either direction", () => {
			expect(compare("1.2.3", "2.0.0")).toBe(true);
			expect(compare("1.0.0", "1.5.0")).toBe(true);
		});
	});
});
