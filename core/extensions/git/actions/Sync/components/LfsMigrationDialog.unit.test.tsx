/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import t from "@ext/localization/locale/translate";
import { act, fireEvent, render, screen } from "@testing-library/react";
import LfsMigrationDialog from "./LfsMigrationDialog";

const mockFetch = jest.fn();
jest.mock("@core-ui/ApiServices/FetchService", () => ({
	__esModule: true,
	default: { fetch: (...args: unknown[]) => mockFetch(...args) },
}));

const mockPublish = jest.fn(async (..._args: unknown[]) => true);
jest.mock("@ext/git/actions/Publish/logic/PublishEmitter", () => ({
	PublishEmitter: { publish: (...args: unknown[]) => mockPublish(...args) },
}));

jest.mock("@ext/git/core/GitPublish/usePublishProgress", () => ({
	__esModule: true,
	default: () => ({ progress: null }),
}));

const apiUrlCreator = {
	catalogName: "docs",
	getWorkspaceLfsMigrationStats: () => "stats-url",
	applyWorkspaceLfsMigration: (leavePublish = false) => `apply-url?leavePublish=${leavePublish}`,
} as unknown as ApiUrlCreator;

const LEFT = { files: [".gitattributes", "img.psd"], commitMessage: "chore: sync LFS settings from workspace" };
const response = (body: unknown) => ({ ok: true, json: async () => body });

const answer = (apply: unknown) =>
	mockFetch.mockImplementation(async (url: string) =>
		url === "stats-url" ? response({ fileCount: 1, totalSize: 10 }) : apply,
	);

const renderDialog = (onSettled = jest.fn()) => {
	render(<LfsMigrationDialog added={["*.psd"]} apiUrlCreator={apiUrlCreator} onSettled={onSettled} removed={[]} />);
	return onSettled;
};

const click = async (name: string) => {
	await act(async () => {
		fireEvent.click(screen.getByRole("button", { name }));
	});
};

beforeEach(() => {
	jest.clearAllMocks();
});

describe("LfsMigrationDialog", () => {
	it("publishes what the migration left, through the ordinary publish", async () => {
		answer(response({ mergeData: { ok: true }, publish: LEFT }));
		const onSettled = renderDialog();

		await click(t("git.lfs-migration.alert.migrate"));

		expect(mockFetch).toHaveBeenCalledWith("apply-url?leavePublish=true");
		expect(mockPublish).toHaveBeenCalledWith(apiUrlCreator, LEFT.commitMessage, LEFT.files);
		expect(onSettled).toHaveBeenCalledWith({ ok: true });
	});

	it("hands the conflicts of the migration's pull back without publishing", async () => {
		const mergeData = { ok: false, conflictsPaths: ["article.md"] };
		answer(response({ mergeData }));
		const onSettled = renderDialog();

		await click(t("git.lfs-migration.alert.migrate"));

		expect(mockPublish).not.toHaveBeenCalled();
		expect(onSettled).toHaveBeenCalledWith(mergeData);
	});

	it("migrates nothing on «later»", async () => {
		answer(response({ mergeData: { ok: true }, publish: LEFT }));
		const onSettled = renderDialog();

		await click(t("git.lfs-migration.alert.later"));

		expect(mockFetch).not.toHaveBeenCalledWith(expect.stringContaining("apply-url"));
		expect(mockPublish).not.toHaveBeenCalled();
		expect(onSettled).toHaveBeenCalledWith(undefined);
	});
});
