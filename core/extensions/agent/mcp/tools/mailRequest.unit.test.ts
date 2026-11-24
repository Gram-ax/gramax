import resolveModule from "@app/resolveModule/frontend";
import type { ToolExecutionContext } from "../tool";
import { runMailRequest } from "./mailRequest";

jest.mock("@app/resolveModule/frontend", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: jest.fn(),
}));

const mailFetchRejectsWith = (error: unknown) => {
	jest.mocked(resolveModule).mockReturnValue(jest.fn().mockRejectedValue(error) as never);
};

const run = () =>
	runMailRequest({ input: { url: "imaps://imap.example.com/INBOX", command: "NOOP" } } as ToolExecutionContext);

describe("runMailRequest", () => {
	test("reports the message of a plain-object rejection from the native plugin", async () => {
		mailFetchRejectsWith({ message: "LOGIN failed: invalid credentials" });

		await expect(run()).resolves.toMatchObject({
			ok: false,
			error: "Mail request failed: LOGIN failed: invalid credentials",
		});
	});

	test("reports the message of an Error rejection", async () => {
		mailFetchRejectsWith(new Error("connection refused"));

		await expect(run()).resolves.toMatchObject({ error: "Mail request failed: connection refused" });
	});
});
