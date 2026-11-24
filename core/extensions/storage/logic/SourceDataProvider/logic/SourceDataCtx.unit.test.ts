import GitError from "@ext/git/core/GitCommands/errors/GitError";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import { InvalidSourceData } from "@ext/storage/logic/SourceDataProvider/error/InvalidSourceData";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import SourceDataCtx from "./SourceDataCtx";

const mockCredentialsValid = jest.fn<Promise<boolean>, []>();

jest.mock("@ext/git/actions/Source/makeSourceApi", () => ({
	makeSourceApi: () => ({ isCredentialsValid: () => mockCredentialsValid() }),
}));

/** What a portal's auto-pull and webhook pull clone with: the server's token, and no one to tell about it. */
const serverSource = (): GitSourceData => ({
	sourceType: SourceType.gitLab,
	domain: "ges.example",
	userName: "autopull",
	userEmail: "autopull",
	token: "server-token",
});

describe("SourceDataCtx without an availability listener, as the server's credentials", () => {
	test("reports credentials the source refuses as invalid source data", async () => {
		mockCredentialsValid.mockResolvedValue(false);
		const ctx = SourceDataCtx.init<GitSourceData>(serverSource(), null, null, null);

		await expect(ctx.assertValid(new Error("clone failed"))).rejects.toBeInstanceOf(InvalidSourceData);
	});

	test("passes the git error on when the credentials are fine", async () => {
		mockCredentialsValid.mockResolvedValue(true);
		const ctx = SourceDataCtx.init<GitSourceData>(serverSource(), null, null, null);
		const cloneError = new Error("clone failed");

		await expect(ctx.assertValid(cloneError)).rejects.toBe(cloneError);
	});
});

describe("SourceDataCtx after a git failure to reach the server", () => {
	test.each([GitErrorCode.NetworkConntectionError, GitErrorCode.NetworkTimeoutError])(
		"passes a %s on without waiting for the credentials check",
		async (code) => {
			mockCredentialsValid.mockReturnValue(new Promise(() => {}));
			const ctx = SourceDataCtx.init<GitSourceData>(serverSource(), null, null, null);
			const networkError = new GitError(
				code,
				new Error("SSL error: syscall failure: Connection reset by peer"),
				{},
			);

			await expect(ctx.assertValid(networkError)).rejects.toBe(networkError);
		},
	);
});

describe("SourceDataCtx in a GES Cloud workspace", () => {
	beforeEach(() => mockCredentialsValid.mockReset());

	const pushError = () =>
		new GitError(GitErrorCode.HttpError, new Error("unexpected http status code: 503"), {}, "push");

	test("reports git server maintenance instead of checking the credentials", async () => {
		const ctx = SourceDataCtx.init<GitSourceData>(serverSource(), null, null, async () => true);

		const error = await ctx.assertValid(pushError()).catch((e: GitError) => e);

		expect(error).toBeInstanceOf(GitError);
		expect((error as GitError).props).toMatchObject({
			errorCode: GitErrorCode.GitServerMaintenanceError,
			caller: "push",
		});
		expect(mockCredentialsValid).not.toHaveBeenCalled();
	});

	test("does not ask about maintenance for an error that is not an HTTP failure", async () => {
		mockCredentialsValid.mockResolvedValue(true);
		const isUnderMaintenance = jest.fn(async () => true);
		const ctx = SourceDataCtx.init<GitSourceData>(serverSource(), null, null, isUnderMaintenance);
		const error = new GitError(GitErrorCode.PushRejectedError, new Error("non-fast-forward"), {}, "push");

		await expect(ctx.assertValid(error)).rejects.toBe(error);
		expect(isUnderMaintenance).not.toHaveBeenCalled();
	});

	test("passes the git error on when there is no maintenance", async () => {
		mockCredentialsValid.mockResolvedValue(true);
		const ctx = SourceDataCtx.init<GitSourceData>(serverSource(), null, null, async () => false);
		const error = pushError();

		await expect(ctx.assertValid(error)).rejects.toBe(error);
	});
});
