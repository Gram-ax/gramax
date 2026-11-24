/** @jest-environment node */
import RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import FileRepository from "@ext/git/core/Repository/test/utils/FileRepository";
import type WorkdirRepository from "@ext/git/core/Repository/WorkdirRepository";
import t from "@ext/localization/locale/translate";
import fs from "fs";

describe("branch checkout mode", () => {
	let fixture: FileRepository;
	let repo: WorkdirRepository;
	const data = FileRepository.sourceData;
	const read = () => fs.readFileSync(`${fixture.firstPath}/init`, "utf8");
	const write = (text: string) => fs.writeFileSync(`${fixture.firstPath}/init`, text);

	beforeEach(async () => {
		fixture = new FileRepository(__dirname);
		repo = fixture.create().firstInstance;
		await repo.gvc.createNewBranch("local");
		await repo.getState();
	});

	afterEach(async () => {
		await RepositoryProvider.resetRepo();
		fixture.clear();
	});

	test("blocks checkout and preserves the current branch when transferring is disabled", async () => {
		write("local edit");

		await expect(repo.checkout({ data, branch: "master", transferChanges: false })).rejects.toThrow(
			t("git.checkout.error.local-changes-present"),
		);

		expect((await repo.gvc.getCurrentBranch()).toString()).toBe("local");
		expect(read()).toBe("local edit");
	});

	test("allows clean checkout when transferring is disabled", async () => {
		await repo.checkout({ data, branch: "master", transferChanges: false });

		expect((await repo.gvc.getCurrentBranch()).toString()).toBe("master");
	});

	test("transfers local changes when enabled", async () => {
		write("local edit");

		await repo.checkout({ data, branch: "master", transferChanges: true });

		expect((await repo.gvc.getCurrentBranch()).toString()).toBe("master");
		expect(read()).toBe("local edit");
	});
});
