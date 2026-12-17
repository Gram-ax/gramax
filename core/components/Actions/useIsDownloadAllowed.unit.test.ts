import type { PortalProps } from "@core/FileStructue/Catalog/portalProps";
import { isDownloadAllowed } from "./useIsDownloadAllowed";

const cases: [string, boolean, PortalProps | undefined, boolean][] = [
	["off on the portal", true, { download: false }, false],
	["on on the portal when the group is absent", true, undefined, true],
	["on on the portal when only another switch is off", true, { rating: false }, true],
	["on in the editor even when the catalog switched them off", false, { download: false }, true],
];

describe("downloads of a catalog", () => {
	test.each(cases)("are %s", (_, isDocportal, portal, expected) => {
		expect(isDownloadAllowed(isDocportal, portal)).toBe(expected);
	});
});
