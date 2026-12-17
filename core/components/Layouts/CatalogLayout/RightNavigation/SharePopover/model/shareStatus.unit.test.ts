import { getShareStatus, hasOtherCatalogAccess } from "./shareStatus";

const defaults = {
	isReadOnly: false,
	isReader: false,
	isUnpublished: false,
	isOpenSource: false,
	canLoadAccess: true,
	accessError: false,
	hasOtherAccess: false,
};

describe("share status", () => {
	it("shows the reader status in a read-only mode even when the catalog is not published", () => {
		expect(getShareStatus({ ...defaults, isReadOnly: true, isReader: true, isUnpublished: true })).toBe("reader");
	});
	it("offers to publish a catalog GES grants no rights on yet", () => {
		expect(getShareStatus({ ...defaults, isReader: true, isUnpublished: true })).toBe("unpublished");
	});
	it("prioritizes unpublished over cloud", () => {
		expect(getShareStatus({ ...defaults, isUnpublished: true })).toBe("unpublished");
	});
	it("distinguishes restricted and closed access", () => {
		expect(getShareStatus({ ...defaults, hasOtherAccess: true })).toBe("restricted");
		expect(getShareStatus(defaults)).toBe("closed");
	});
	it("shows loading until access arrives and unknown only on a load error", () => {
		expect(getShareStatus({ ...defaults, hasOtherAccess: undefined })).toBe("loading");
		expect(getShareStatus({ ...defaults, hasOtherAccess: undefined, accessError: true })).toBe("unknown");
	});
	it("treats open source access as managed in git", () => {
		expect(
			getShareStatus({ ...defaults, isOpenSource: true, canLoadAccess: false, hasOtherAccess: undefined }),
		).toBe("restricted");
	});
	it("falls back to plain sharing when the user cannot read catalog access", () => {
		expect(getShareStatus({ ...defaults, canLoadAccess: false, hasOtherAccess: undefined })).toBe("reader");
	});
});

describe("other catalog access", () => {
	const access = { users: [{ value: "owner@example.com", role: "catalogOwner" as const }], groups: [] };
	it("does not count the current user", () => {
		expect(hasOtherCatalogAccess(access, "OWNER@example.com")).toBe(false);
	});
	it("counts other users and enabled groups", () => {
		expect(
			hasOtherCatalogAccess(
				{ ...access, externalUsers: [{ value: "reader@example.com", role: "reader" }] },
				"owner@example.com",
			),
		).toBe(true);
		expect(
			hasOtherCatalogAccess(
				{ ...access, groups: [{ id: "team", role: "reader", source: "gx" as never }] },
				"owner@example.com",
			),
		).toBe(true);
	});
	it("ignores disabled access entries", () => {
		expect(
			hasOtherCatalogAccess(
				{ ...access, externalUsers: [{ value: "reader@example.com", role: "reader", disabled: true }] },
				"owner@example.com",
			),
		).toBe(false);
	});
});
