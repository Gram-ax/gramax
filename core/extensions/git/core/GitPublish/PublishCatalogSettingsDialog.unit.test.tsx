/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import t from "@ext/localization/locale/translate";
import { act, fireEvent, render, screen } from "@testing-library/react";
import PublishCatalogSettingsDialog from "./PublishCatalogSettingsDialog";

const mockResetValue = jest.fn();
jest.mock("@core-ui/ContextServices/ModalToOpenService/ModalToOpenService", () => ({
	__esModule: true,
	default: { resetValue: (...args: unknown[]) => mockResetValue(...args) },
}));

const mockPublish = jest.fn(async (..._args: unknown[]) => true);
jest.mock("@ext/git/actions/Publish/logic/PublishEmitter", () => ({
	PublishEmitter: { publish: (...args: unknown[]) => mockPublish(...args) },
}));

jest.mock("@ext/git/core/GitPublish/usePublishProgress", () => ({
	__esModule: true,
	default: () => ({ progress: null }),
}));

const SETTINGS_FILES = ["docs/.doc-root.yaml", "docs/.icons/star.svg"];
const apiUrlCreator = { catalogName: "docs" } as unknown as ApiUrlCreator;

const click = async (name: string) => {
	await act(async () => {
		fireEvent.click(screen.getByRole("button", { name }));
	});
};

beforeEach(() => {
	jest.clearAllMocks();
});

describe("PublishCatalogSettingsDialog", () => {
	it("asks whether to publish the catalog settings", () => {
		render(<PublishCatalogSettingsDialog apiUrlCreator={apiUrlCreator} files={SETTINGS_FILES} />);

		expect(screen.getByRole("alertdialog", { name: t("git.publish.catalog-settings.title") })).toBeTruthy();
	});

	it("publishes the settings files it was opened with on «publish»", async () => {
		render(<PublishCatalogSettingsDialog apiUrlCreator={apiUrlCreator} files={SETTINGS_FILES} />);

		await click(t("git.publish.catalog-settings.publish"));

		expect(mockPublish).toHaveBeenCalledWith(
			apiUrlCreator,
			t("git.publish.catalog-settings.commit-message"),
			SETTINGS_FILES,
		);
		expect(mockResetValue).toHaveBeenCalled();
	});

	it("only closes on «later», leaving the settings to a later publish", async () => {
		render(<PublishCatalogSettingsDialog apiUrlCreator={apiUrlCreator} files={SETTINGS_FILES} />);

		await click(t("git.publish.catalog-settings.cancel"));

		expect(mockPublish).not.toHaveBeenCalled();
		expect(mockResetValue).toHaveBeenCalled();
	});
});
