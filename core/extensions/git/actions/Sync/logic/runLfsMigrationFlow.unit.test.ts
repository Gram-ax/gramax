/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */
import type { CheckWorkspaceLfsDivergenceResult } from "@app/commands/versionControl/lfs/checkWorkspaceLfsDivergence";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import tryOpenMergeConflict from "@ext/git/actions/MergeConflictHandler/logic/tryOpenMergeConflict";
import type { LfsMigrationDialogProps } from "@ext/git/actions/Sync/components/LfsMigrationDialog";
import runLfsMigrationFlow from "./runLfsMigrationFlow";

jest.mock("@core-ui/ApiServices/FetchService", () => ({ __esModule: true, default: { fetch: jest.fn() } }));
jest.mock("@core-ui/ContextServices/ModalToOpenService/ModalToOpenService", () => ({
	__esModule: true,
	default: { hasValue: jest.fn(), setValue: jest.fn(), resetValue: jest.fn() },
}));
jest.mock("@ext/git/actions/MergeConflictHandler/logic/tryOpenMergeConflict", () => ({
	__esModule: true,
	default: jest.fn(),
}));

const apiUrlCreator = {
	checkWorkspaceLfsDivergence: () => "/check",
	applyWorkspaceLfsMigration: () => "/apply",
} as unknown as ApiUrlCreator;

const divergence: CheckWorkspaceLfsDivergenceResult = { added: ["*.png"], removed: [], legacyStaged: false };
const response = (body: unknown) => ({ ok: true, json: async () => body }) as never;

beforeEach(() => {
	jest.resetAllMocks();
});

test.each([
	{ added: ["*.png"], removed: [] },
	{ added: [], removed: ["*.png"] },
])("Cloud automatically migrates changed patterns: %j", async (patterns) => {
	jest.mocked(FetchService.fetch)
		.mockResolvedValueOnce(response({ ...divergence, ...patterns, autoMigrate: true }))
		.mockResolvedValueOnce(response({ mergeData: { ok: true } }));

	await runLfsMigrationFlow(apiUrlCreator);

	expect(ModalToOpenService.setValue).not.toHaveBeenCalled();
	expect(FetchService.fetch).toHaveBeenNthCalledWith(
		2,
		"/apply",
		undefined,
		expect.anything(),
		expect.anything(),
		true,
	);
});

test.each([false, undefined])("keeps the confirmation when autoMigrate=%s", async (autoMigrate) => {
	jest.mocked(FetchService.fetch).mockResolvedValueOnce(response({ ...divergence, autoMigrate }));
	jest.mocked(ModalToOpenService.setValue).mockImplementation((_modal, props: LfsMigrationDialogProps) => {
		props.onSettled(false);
	});

	await runLfsMigrationFlow(apiUrlCreator);

	expect(ModalToOpenService.setValue).toHaveBeenCalledWith(ModalToOpen.LfsMigration, expect.anything());
	expect(FetchService.fetch).toHaveBeenCalledTimes(1);
});

test("unchanged Cloud rules do not start migration", async () => {
	jest.mocked(FetchService.fetch).mockResolvedValueOnce(
		response({ added: [], removed: [], legacyStaged: false, autoMigrate: true }),
	);

	await runLfsMigrationFlow(apiUrlCreator);

	expect(FetchService.fetch).toHaveBeenCalledTimes(1);
	expect(ModalToOpenService.setValue).not.toHaveBeenCalled();
});

test("automatic migration opens the usual conflict handler when the pull conflicts", async () => {
	const mergeData = { ok: false, conflictsPaths: ["article.md"] };
	jest.mocked(FetchService.fetch)
		.mockResolvedValueOnce(response({ ...divergence, autoMigrate: true }))
		.mockResolvedValueOnce(response({ mergeData }));

	await runLfsMigrationFlow(apiUrlCreator);

	expect(tryOpenMergeConflict).toHaveBeenCalledWith({ mergeData });
});

test("an automatic migration failure keeps error notifications enabled", async () => {
	jest.mocked(FetchService.fetch)
		.mockResolvedValueOnce(response({ ...divergence, autoMigrate: true }))
		.mockResolvedValueOnce({ ok: false } as never);

	await runLfsMigrationFlow(apiUrlCreator);

	expect(FetchService.fetch).toHaveBeenNthCalledWith(
		2,
		"/apply",
		undefined,
		expect.anything(),
		expect.anything(),
		true,
	);
	expect(tryOpenMergeConflict).not.toHaveBeenCalled();
});

test("legacy staged attributes still migrate silently", async () => {
	jest.mocked(FetchService.fetch)
		.mockResolvedValueOnce(response({ added: [], removed: [], legacyStaged: true }))
		.mockResolvedValueOnce(response({ mergeData: { ok: true } }));

	await runLfsMigrationFlow(apiUrlCreator);

	expect(ModalToOpenService.setValue).not.toHaveBeenCalled();
	expect(FetchService.fetch).toHaveBeenNthCalledWith(
		2,
		"/apply",
		undefined,
		expect.anything(),
		expect.anything(),
		false,
	);
});
