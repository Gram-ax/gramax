/** @jest-environment node */
import { canAddHomeWidgets } from "./canAddHomeWidgets";

describe("canAddHomeWidgets", () => {
	test.each([
		[false, undefined, true],
		[false, false, true],
		[false, true, true],
		[true, undefined, false],
		[true, false, false],
		[true, true, true],
	] as const)("Cloud: %s, storage: %s", (isCloudWorkspace, cloudWidgetStorageConfigured, expected) => {
		expect(canAddHomeWidgets({ isCloudWorkspace, cloudWidgetStorageConfigured })).toBe(expected);
	});
});
