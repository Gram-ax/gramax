import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import getPageBranchName from "@core/utils/getPageBranchName";

jest.mock("@app/resolveModule/env", () => ({
	getExecutingEnvironment: jest.fn(),
}));

const getExecutingEnvironment: jest.Mock = jest.requireMock("@app/resolveModule/env").getExecutingEnvironment;

const catalog = ({
	branch,
	git = true,
	versions = [],
}: {
	branch?: () => Promise<string>;
	git?: boolean;
	versions?: string[];
}) =>
	({
		props: { resolvedVersions: versions },
		// Every catalog has a gvc; only a git one has a storage.
		repo: {
			gvc: { getCurrentBranchName: git ? (branch ?? (() => Promise.resolve("master"))) : noRepository },
			storage: git ? {} : null,
		},
	}) as unknown as ReadonlyCatalog;

const detached = () => Promise.reject(new Error("HEAD does not point to a branch"));
const noRepository = jest.fn(() => Promise.reject(new Error("could not find repository")));

describe("getPageBranchName", () => {
	describe("an app that edits the catalog", () => {
		beforeEach(() => getExecutingEnvironment.mockReturnValue("web"));

		it("reports the branch the repository is on", async () => {
			expect(await getPageBranchName(catalog({}))).toBe("master");
		});

		it("reports nothing for a catalog without git, and does not ask git", async () => {
			expect(await getPageBranchName(catalog({ git: false }))).toBeUndefined();
			expect(noRepository).not.toHaveBeenCalled();
		});

		it("reports no branch when git names none", async () => {
			expect(await getPageBranchName(catalog({ branch: detached }))).toBeNull();
		});
	});

	describe("a static build", () => {
		beforeEach(() => getExecutingEnvironment.mockReturnValue("cli"));

		it("reports nothing without versions", async () => {
			expect(await getPageBranchName(catalog({}))).toBeUndefined();
		});

		it("reports the branch a versioned build is made from", async () => {
			expect(await getPageBranchName(catalog({ versions: ["v1"] }))).toBe("master");
		});

		it("reports no branch for a versioned build from a detached checkout", async () => {
			expect(await getPageBranchName(catalog({ branch: detached, versions: ["v1"] }))).toBeNull();
		});
	});
});
