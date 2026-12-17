/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */
import type { CheckWorkspaceLfsDivergenceResult } from "@app/commands/versionControl/lfs/checkWorkspaceLfsDivergence";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import tryOpenMergeConflict from "@ext/git/actions/MergeConflictHandler/logic/tryOpenMergeConflict";
import { PublishEmitter } from "@ext/git/actions/Publish/logic/PublishEmitter";
import type { LfsMigrationDialogProps } from "@ext/git/actions/Sync/components/LfsMigrationDialog";
import runLfsMigrationFlow from "./runLfsMigrationFlow";

jest.mock("@core-ui/ApiServices/FetchService", () => ({ __esModule: true, default: { fetch: jest.fn() } }));
jest.mock("@core-ui/ContextServices/ModalToOpenService/ModalToOpenService", () => ({
	__esModule: true,
	default: { hasValue: jest.fn(), setValue: jest.fn(), resetValue: jest.fn() },
}));
jest.mock("@ext/git/actions/Publish/logic/PublishEmitter", () => ({
	PublishEmitter: { isPublishing: jest.fn() },
}));
jest.mock("@ext/git/actions/MergeConflictHandler/logic/tryOpenMergeConflict", () => ({
	__esModule: true,
	default: jest.fn(),
}));

const apiUrlCreator = {
	catalogName: "docs",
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

	await runLfsMigrationFlow(apiUrlCreator);

	expect(ModalToOpenService.setValue).toHaveBeenCalledWith(ModalToOpen.LfsMigration, expect.anything());
	expect(FetchService.fetch).toHaveBeenCalledTimes(1);
});

test("the sync does not wait for the dialog: it publishes through a sync of its own", async () => {
	jest.mocked(FetchService.fetch).mockResolvedValueOnce(response(divergence));

	await runLfsMigrationFlow(apiUrlCreator);

	expect(ModalToOpenService.setValue).toHaveBeenCalledWith(ModalToOpen.LfsMigration, expect.anything());
	expect(ModalToOpenService.resetValue).not.toHaveBeenCalled();
});

test("conflicts the dialog's migration ran into open the usual conflict handler", async () => {
	const mergeData = { ok: false, conflictsPaths: ["article.md"] };
	jest.mocked(FetchService.fetch).mockResolvedValueOnce(response(divergence));
	jest.mocked(ModalToOpenService.setValue).mockImplementation((_modal, props: LfsMigrationDialogProps) => {
		props.onSettled(mergeData);
	});

	await runLfsMigrationFlow(apiUrlCreator);

	expect(ModalToOpenService.resetValue).toHaveBeenCalled();
	expect(tryOpenMergeConflict).toHaveBeenCalledWith({ mergeData });
});

test("checks nothing while the catalog is publishing: the publish carries what a migration staged", async () => {
	jest.mocked(PublishEmitter.isPublishing).mockReturnValue(true);

	await runLfsMigrationFlow(apiUrlCreator);

	expect(PublishEmitter.isPublishing).toHaveBeenCalledWith("docs");
	expect(FetchService.fetch).not.toHaveBeenCalled();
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
