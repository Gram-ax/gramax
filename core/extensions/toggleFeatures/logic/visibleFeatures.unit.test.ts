import type { Feature } from "@ext/toggleFeatures/features";
import { FeatureTarget } from "@ext/toggleFeatures/features";
import { type FeatureVisibilityContext, visibleFeatures } from "./useVisibleFeatures";

const makeFeature = (name: string, overrides: Partial<Feature> = {}): Feature =>
	({
		name,
		icon: "zap",
		title: { ru: name, en: name },
		default: false,
		isEnabled: false,
		targets: FeatureTarget.all,
		...overrides,
	}) as Feature;

const context = (overrides: Partial<FeatureVisibilityContext> = {}): FeatureVisibilityContext => ({
	isMac: false,
	isTauri: false,
	isDocportal: false,
	isRelease: false,
	canConfigure: true,
	...overrides,
});

describe("visibleFeatures", () => {
	it("returns nothing when the environment offers no features at all", () => {
		expect(visibleFeatures([], context())).toEqual([]);
	});

	it("drops in-dev features on a release build, leaving nothing to show", () => {
		const features = [makeFeature("new-diffs", { status: "in-dev" })];

		expect(visibleFeatures(features, context({ isRelease: true }))).toEqual([]);
		expect(visibleFeatures(features, context({ isRelease: false }))).toHaveLength(1);
	});

	it("hides cloud on mac desktop", () => {
		const features = [makeFeature("cloud")];

		expect(visibleFeatures(features, context({ isMac: true, isTauri: true }))).toEqual([]);
		expect(visibleFeatures(features, context({ isMac: true, isTauri: false }))).toHaveLength(1);
	});

	it("hides everything in docportal from a user who cannot configure the workspace", () => {
		const features = [makeFeature("cloud")];

		expect(visibleFeatures(features, context({ isDocportal: true, canConfigure: false }))).toEqual([]);
		expect(visibleFeatures(features, context({ isDocportal: true, canConfigure: true }))).toHaveLength(1);
	});
});
