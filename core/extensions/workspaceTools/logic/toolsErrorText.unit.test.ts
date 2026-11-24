import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import { toolsFailure } from "./toolsErrorText";

describe("toolsFailure", () => {
	test.each([GitErrorCode.NetworkConntectionError, GitErrorCode.NetworkTimeoutError])(
		"names %s a network failure",
		(code) => {
			expect(toolsFailure("git said so", code)).toEqual({ message: "git said so", code: "network" });
		},
	);

	test("names a refused or missing repository a lack of access, in its own words", () => {
		expect(toolsFailure("git said so", GitErrorCode.NotAuthorizedError).code).toBe("no-access");
		expect(toolsFailure("git said so", GitErrorCode.RemoteRepositoryNotFoundError).code).toBe("no-access");
	});

	test("keeps git's words and no reason for anything else", () => {
		expect(toolsFailure("git said so", GitErrorCode.HttpError)).toEqual({ message: "git said so" });
	});
});
