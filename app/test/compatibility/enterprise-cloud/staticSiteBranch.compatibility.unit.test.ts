import { getBranchNameSyntaxError } from "@ext/git/actions/Branch/components/logic/validateBranchError";
import { isStaticSiteBranch } from "../../../../services/target/enterprise-cloud/src/Logic/StaticSite/staticSiteBranch";

const NAMES = [
	"main",
	"release/документы",
	"feature/MP-1_x.y",
	"-dash",
	"with space",
	"tab\tname",
	"bell\u0007",
	"star*",
	"tilde~1",
	"colon:",
	"back\\slash",
	".hidden",
	"a..b",
	"a//b",
	"trailing/",
	"trailing.",
	"HEAD",
	"x.lock",
	"xlock",
];

describe("isStaticSiteBranch", () => {
	it.each(NAMES)("accepts %j exactly when the app lets a branch be named so", (name) => {
		expect(isStaticSiteBranch(name)).toBe(getBranchNameSyntaxError(name) === null);
	});
});
