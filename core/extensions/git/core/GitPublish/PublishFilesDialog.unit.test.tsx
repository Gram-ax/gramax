/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import { act, fireEvent, render, screen } from "@testing-library/react";
import PublishFilesDialog, { type PublishFiles } from "./PublishFilesDialog";

const mockPublish = jest.fn(async (..._args: unknown[]) => true);
jest.mock("@ext/git/actions/Publish/logic/PublishEmitter", () => ({
	PublishEmitter: { publish: (...args: unknown[]) => mockPublish(...args) },
}));

jest.mock("@ext/git/core/GitPublish/usePublishProgress", () => ({
	__esModule: true,
	default: () => ({ progress: null }),
}));

const apiUrlCreator = { catalogName: "docs" } as unknown as ApiUrlCreator;

const renderDialog = (prepare: () => Promise<PublishFiles>, onSettled = jest.fn()) => {
	render(
		<PublishFilesDialog
			apiUrlCreator={apiUrlCreator}
			cancelText="Позже"
			confirmText="Опубликовать"
			description="Тело"
			onSettled={onSettled}
			prepare={prepare}
			title="Опубликовать файлы?"
		/>,
	);
	return onSettled;
};

const click = async (name: string) => {
	await act(async () => {
		fireEvent.click(screen.getByRole("button", { name }));
	});
};

beforeEach(() => jest.clearAllMocks());

describe("PublishFilesDialog", () => {
	it("publishes exactly the prepared files with the prepared message", async () => {
		const onSettled = renderDialog(async () => ({
			files: [".doc-root.yaml", ".gitattributes"],
			commitMessage: "msg",
		}));

		await click("Опубликовать");

		expect(mockPublish).toHaveBeenCalledWith(apiUrlCreator, "msg", [".doc-root.yaml", ".gitattributes"]);
		expect(onSettled).toHaveBeenCalledWith(true);
	});

	it("reports a publish that did not reach the storage", async () => {
		mockPublish.mockResolvedValueOnce(false);
		const onSettled = renderDialog(async () => ({ files: [".doc-root.yaml"], commitMessage: "msg" }));

		await click("Опубликовать");

		expect(onSettled).toHaveBeenCalledWith(false);
	});

	it("publishes nothing when there is nothing prepared", async () => {
		const onSettled = renderDialog(async () => ({ files: [], commitMessage: "msg" }));

		await click("Опубликовать");

		expect(mockPublish).not.toHaveBeenCalled();
		expect(onSettled).toHaveBeenCalledWith(false);
	});

	it("neither prepares nor publishes when put off", async () => {
		const prepare = jest.fn();
		const onSettled = renderDialog(prepare);

		await click("Позже");

		expect(prepare).not.toHaveBeenCalled();
		expect(mockPublish).not.toHaveBeenCalled();
		expect(onSettled).toHaveBeenCalledWith(false);
	});
});
