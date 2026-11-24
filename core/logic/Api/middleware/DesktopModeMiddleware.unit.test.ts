/**
 * @jest-environment node
 */

import type { CommandTree } from "@app/commands";
import { isServerMode } from "@app/resolveModule/env";
import type Application from "@app/types/Application";
import { Command } from "@app/types/Command";
import type ApiRequest from "@core/Api/ApiRequest";
import type ApiResponse from "@core/Api/ApiResponse";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Middleware from "@core/Api/middleware/Middleware";

jest.mock("@app/resolveModule/env", () => {
	const actual = jest.requireActual("@app/resolveModule/env");
	return { ...actual, isServerMode: jest.fn(actual.isServerMode) };
});

const PORTAL_REFUSAL = "This action is not available on the documentation portal";
const UPLOAD_REFUSAL = "This action is unavailable while the catalog is being uploaded to the cloud";

const run = async (isReadOnly: boolean, middleware = new DesktopModeMiddleware()) => {
	const app = { conf: { isReadOnly }, contextFactory: { fromNode: async () => ({ ui: "en" }) } };
	const next = { Process: jest.fn() };
	const res = { statusCode: undefined as number, setHeader: () => {}, send: jest.fn() };

	middleware.init({ app: app as unknown as Application, commands: {} as CommandTree });
	middleware.SetNext(next as unknown as Middleware);
	await middleware.Process({ query: {}, headers: {} } as unknown as ApiRequest, res as unknown as ApiResponse);
	return { next, status: res.statusCode, body: res.send.mock.calls[0]?.[0] };
};

describe("DesktopModeMiddleware", () => {
	afterEach(() => {
		jest.mocked(isServerMode).mockReset();
	});

	describe("on the portal", () => {
		beforeEach(() => jest.mocked(isServerMode).mockReturnValue(true));

		test("refuses the command and says the portal does not have it", async () => {
			const { next, status, body } = await run(true);

			expect(status).toBe(403);
			expect(body.message).toBe(PORTAL_REFUSAL);
			expect(next.Process).not.toHaveBeenCalled();
		});

		test("names the refused command in the technical details", async () => {
			const middleware = new DesktopModeMiddleware();
			Command.create({ path: "catalog/cloud/upload", middlewares: [middleware], do: () => {} });

			const { body } = await run(true, middleware);

			expect(body.props.showCause).toBe(true);
			expect(body.cause.stack).toBe(
				"Command: catalog/cloud/upload\nStatus: 403\nMessage: Not available on the documentation portal",
			);
		});

		test("offers no technical details outside a command, where there is nothing to name", async () => {
			const { body } = await run(true);

			expect(body.props.showCause).toBe(false);
			expect(body.cause).toBeUndefined();
		});
	});

	describe("on the desktop while a catalog is uploaded to the cloud", () => {
		beforeEach(() => jest.mocked(isServerMode).mockReturnValue(false));

		test("refuses the command and does not mention the portal", async () => {
			const { next, status, body } = await run(true);

			expect(status).toBe(403);
			expect(body.message).toBe(UPLOAD_REFUSAL);
			expect(body.message).not.toBe(PORTAL_REFUSAL);
			expect(next.Process).not.toHaveBeenCalled();
		});

		test("lets the command through once the upload is over", async () => {
			const { next, status } = await run(false);

			expect(status).toBeUndefined();
			expect(next.Process).toHaveBeenCalledTimes(1);
		});
	});
});
