import { FS_EXCLUDE_FILENAMES } from "@core/FileStructue/backend/scanExcludes";
import { SCAN_EXCLUDED_NAMES } from "../../../../services/target/enterprise-cloud/src/Logic/StaticSite/staticSiteScope";

describe("SCAN_EXCLUDED_NAMES", () => {
	it("match the names the app's catalog scan skips", () => {
		expect([...SCAN_EXCLUDED_NAMES].sort()).toEqual([...FS_EXCLUDE_FILENAMES].sort());
	});
});
