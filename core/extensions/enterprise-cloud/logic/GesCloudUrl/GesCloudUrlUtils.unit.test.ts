import { getLinkOrganization, updateGesCloudUrl } from "./GesCloudUrlUtils";

describe("updateGesCloudUrl", () => {
	it.each([
		["https://app.gram.ax", "https://app.gram.ax"],
		["https://app.gram.ax", "https://abc12.gram.ax"],
		["https://app.gram.ax/", "https://abc12.gram.ax"],
		["https://app.gram.ax", "https://abc12.gram.ax/"],
		["https://cloud.gramax.com", "https://abc12.gramax.com"],
	])("does not update when app URL %s is on the same domain as current URL %s", (newAppUrl, currentGesCloudUrl) => {
		expect(updateGesCloudUrl(newAppUrl, currentGesCloudUrl)).toEqual({ updated: false });
	});

	it.each([
		["https://app.gram.ax", "https://abc12.gramax.com", "https://abc12.gram.ax"],
		["https://app.gramax.com", "https://abc12.gram.ax/", "https://abc12.gramax.com"],
		["https://app.gram.ax/", "https://xyz34.gramax.com/catalog?tab=1", "https://xyz34.gram.ax"],
		["https://app.gram.ax:8443", "https://abc12.gramax.com", "https://abc12.gram.ax:8443"],
	])("preserves the organization ID when switching to %s from %s", (newAppUrl, currentGesCloudUrl, expectedUrl) => {
		expect(updateGesCloudUrl(newAppUrl, currentGesCloudUrl)).toEqual({
			updated: true,
			newGesCloudUrl: expectedUrl,
		});
	});

	it("moves the app URL to the new domain", () => {
		expect(updateGesCloudUrl("https://app.gram.ax", "https://app.gramax.com/")).toEqual({
			updated: true,
			newGesCloudUrl: "https://app.gram.ax",
		});
	});

	it.each(["", "app.gram.ax", "/enterprise-cloud", "https://", "https://gram.ax"])(
		"does not update when the new app URL is invalid: %j",
		(newAppUrl) => {
			expect(updateGesCloudUrl(newAppUrl, "https://abc12.gramax.com")).toEqual({ updated: false });
		},
	);

	it.each(["", "abc12.gramax.com", "/enterprise-cloud", "https://", "https://gramax.com"])(
		"does not update when the current URL is invalid: %j",
		(currentGesCloudUrl) => {
			expect(updateGesCloudUrl("https://app.gram.ax", currentGesCloudUrl)).toEqual({ updated: false });
		},
	);
});

describe("getLinkOrganization", () => {
	it("needs no switch for a link from the current organization", () => {
		expect(getLinkOrganization("abc12.gram.ax", "https://abc12.gram.ax", "abc12/4ap")).toEqual({
			organizationId: "abc12",
			needsSwitch: false,
		});
	});

	it.each([
		["6dtad.gram.ax", "https://abc12.gram.ax", "6dtad/4ap"],
		["6dtad.gram.ax", "https://abc12.gram.ax/", "6dtad/4ap"],
		["6dtad.gramax.com", "https://abc12.gramax.com:8443", "6dtad/4ap"],
	])("needs a switch for a link from %s while in %s", (linkHost, gesCloudUrl, group) => {
		expect(getLinkOrganization(linkHost, gesCloudUrl, group)).toEqual({
			organizationId: "6dtad",
			needsSwitch: true,
		});
	});

	it.each([
		["a link from another domain", "docs.company.com", "https://abc12.gram.ax", "6dtad/4ap"],
		["a group of another organization", "6dtad.gram.ax", "https://abc12.gram.ax", "other/4ap"],
		["a host without a subdomain", "gram.ax", "https://abc12.gram.ax", "gram/4ap"],
		["an invalid host", "bad host", "https://abc12.gram.ax", "6dtad/4ap"],
		["an invalid GES Cloud URL", "6dtad.gram.ax", "abc12.gram.ax", "6dtad/4ap"],
	])("returns null for %s", (_, linkHost, gesCloudUrl, group) => {
		expect(getLinkOrganization(linkHost, gesCloudUrl, group)).toBeNull();
	});
});
