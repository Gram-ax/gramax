/**
 * @jest-environment node
 */

import type { CommandTree } from "@app/commands";
import type Application from "@app/types/Application";
import type ApiRequest from "@core/Api/ApiRequest";
import type ApiResponse from "@core/Api/ApiResponse";
import type Middleware from "@core/Api/middleware/Middleware";
import { NetworkConnectMiddleware } from "@core/Api/middleware/NetworkConnectMiddleware";
import NetworkError from "@ext/errorHandlers/network/NetworkError";
import GitError from "@ext/git/core/GitCommands/errors/GitError";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import { InvalidSourceData } from "@ext/storage/logic/SourceDataProvider/error/InvalidSourceData";

jest.mock("@core/Api/middleware/utils", () => ({ buildContext: async () => ({}), getQueryParam: (v: string) => v }));

const run = async (error: Error) => {
	const healthcheck = jest.fn().mockResolvedValue({ isHealthy: false });
	const catalog = { repo: { storage: { getSourceName: async () => "gitlab.example" } } };
	const app = {
		conf: { basePath: { toString: () => "/" } },
		wm: { current: () => ({ getContextlessCatalog: async () => catalog }) },
	};
	const commands = { storage: { sourceData: { healthcheck: { do: healthcheck } } } };

	const middleware = new NetworkConnectMiddleware();
	middleware.init({ app: app as unknown as Application, commands: commands as unknown as CommandTree });
	middleware.SetNext({ Process: jest.fn().mockRejectedValue(error) } as unknown as Middleware);

	const thrown = await middleware
		.Process({ query: { catalogName: "catalog" } } as unknown as ApiRequest, {} as ApiResponse)
		.catch((e: unknown) => e);
	return { thrown, healthcheck };
};

describe("NetworkConnectMiddleware", () => {
	test("reports a failure on an unreachable source as a network error", async () => {
		const { thrown } = await run(new GitError(GitErrorCode.HttpError, new Error("503"), {}, "fetch"));

		expect(thrown).toBeInstanceOf(NetworkError);
	});

	test("passes git server maintenance on without checking the source", async () => {
		const maintenance = new GitError(GitErrorCode.GitServerMaintenanceError, new Error("503"), {}, "fetch");

		const { thrown, healthcheck } = await run(maintenance);

		expect(thrown).toBe(maintenance);
		expect(healthcheck).not.toHaveBeenCalled();
	});

	test("passes invalid source data on without checking the source", async () => {
		const invalid = new InvalidSourceData("gitlab.example", new Error("401"));

		const { thrown, healthcheck } = await run(invalid);

		expect(thrown).toBe(invalid);
		expect(healthcheck).not.toHaveBeenCalled();
	});
});
