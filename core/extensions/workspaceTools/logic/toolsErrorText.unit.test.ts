import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import t from "@ext/localization/locale/translate";
import { toolsFailure } from "./toolsErrorText";

describe("toolsFailure", () => {
	test.each([GitErrorCode.NetworkConntectionError, GitErrorCode.NetworkTimeoutError])(
		"names %s a network failure",
		(code) => {
			expect(toolsFailure("git said so", code)).toEqual({
				message: t("workspace-tools.error-network"),
				code: "network",
			});
		},
	);

	test.each([GitErrorCode.NotAuthorizedError, GitErrorCode.RemoteRepositoryNotFoundError])(
		"names %s a server token access failure on DocPortal",
		(code) => {
			const failure = toolsFailure("git said so", code);
			expect(failure).toEqual({
				message: t("workspace-tools.error-server-no-access"),
				code: "no-access",
			});
			expect(failure.message).toContain("WEBHOOK_TOKEN");
			expect(failure.message).toContain("AUTO_PULL_TOKEN");
		},
	);

	test.each([GitErrorCode.NotAuthorizedError, GitErrorCode.RemoteRepositoryNotFoundError])(
		"keeps the user-facing access failure copy outside DocPortal for %s",
		(code) => {
			expect(toolsFailure("git said so", code, false)).toEqual({
				message: t("workspace-tools.error-no-access"),
				code: "no-access",
			});
		},
	);

	test("never shows an unexpected failure's own text as the message, only as its details", () => {
		const text = "cannot read catalog: nothing at '.workspace/tools'";
		expect(toolsFailure(text, GitErrorCode.HttpError)).toEqual({
			message: t("workspace-tools.error-unexpected"),
			details: text,
		});
		expect(toolsFailure(text, undefined)).toEqual({
			message: t("workspace-tools.error-unexpected"),
			details: text,
		});
	});
});
