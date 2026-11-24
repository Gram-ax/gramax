import { getRepositoryNameByTitle } from "@ext/enterpriseCommon/logic/Catalog/getRepositoryNameByTitle";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps } from "react";
import { type PublishGroupPicker, PublishNewCatalogModal } from "./PublishNewCatalogModal";

jest.mock("@ext/localization/locale/translate", () => (key: string) => key);

jest.mock(
	"@ext/git/actions/Source/GitLab/components/ConnectFields",
	() =>
		({ onChange }: { onChange: (value: { path: string }) => void }) => (
			<>
				{["gramax-test", "other-group"].map((group) => (
					<button key={group} onClick={() => onChange({ path: group })} type="button">
						{group}
					</button>
				))}
			</>
		),
);

const TAKEN_ERROR = "enterprise.init-repo.already-exists";

const renderModal = ({
	connectStorage = jest.fn(async () => ({ success: true as const })),
	isRepositoryNameTaken = jest.fn(async () => false),
}: {
	connectStorage?: ComponentProps<typeof PublishNewCatalogModal>["connectStorage"];
	isRepositoryNameTaken?: PublishGroupPicker["isRepositoryNameTaken"];
} = {}) => {
	render(
		<PublishNewCatalogModal
			askGroup
			connectStorage={connectStorage}
			groupPicker={{ source: {} as GitSourceData, isRepositoryNameTaken }}
			initialCatalogTitle="Моя База"
			initialRepositoryName="moya-baza"
			onClose={jest.fn()}
		/>,
	);
	return { connectStorage, isRepositoryNameTaken };
};

const titleField = () => screen.getByLabelText<HTMLInputElement>("forms.catalog-edit-props.props.title.name");
const codeField = () =>
	screen.getByLabelText<HTMLInputElement>("enterprise-cloud.forms.publish-new-catalog.repository-name", {
		exact: false,
	});
const publishButton = () => screen.getByRole<HTMLButtonElement>("button", { name: "enterprise-cloud.buttons.publish" });

const type = (field: HTMLInputElement, value: string) => fireEvent.change(field, { target: { value } });

const chooseGroup = async (group: string) => {
	fireEvent.click(screen.getByRole("button", { name: group }));
	await waitFor(() => expect(publishButton().disabled).toBe(false));
};

describe("PublishNewCatalogModal", () => {
	it.each(["repositoryName", "catalogTitle"] as const)(
		"ignores an old name check after editing %s while the request is in flight",
		async (field) => {
			let finishCheck: (isTaken: boolean) => void;
			const isRepositoryNameTaken = jest.fn(
				() =>
					new Promise<boolean>((resolve) => {
						finishCheck = resolve;
					}),
			);
			const { connectStorage } = renderModal({ isRepositoryNameTaken });
			fireEvent.click(screen.getByRole("button", { name: "gramax-test" }));
			await waitFor(() => expect(isRepositoryNameTaken).toHaveBeenCalledWith("gramax-test", "moya-baza"));
			await act(async () => {
				type(field === "repositoryName" ? codeField() : titleField(), "Free Name");
			});
			const newCode = codeField().value;
			await act(async () => {
				finishCheck(true);
			});
			expect(screen.queryByText(TAKEN_ERROR)).toBeNull();
			fireEvent.click(publishButton());
			await waitFor(() =>
				expect(connectStorage).toHaveBeenCalledWith(
					field === "catalogTitle" ? "Free Name" : "Моя База",
					newCode,
					"gramax-test",
				),
			);
		},
	);

	it("opens with the code made from the title and publishes it into the chosen group as is", async () => {
		const { connectStorage } = renderModal();

		expect(titleField().value).toBe("Моя База");
		expect(codeField().value).toBe("moya-baza");

		await chooseGroup("gramax-test");
		fireEvent.click(publishButton());

		await waitFor(() => expect(connectStorage).toHaveBeenCalledWith("Моя База", "moya-baza", "gramax-test"));
	});

	it("rewrites the code from the title while the user has not edited the code", () => {
		renderModal();

		type(titleField(), "Моя База 2");

		expect(codeField().value).toBe(getRepositoryNameByTitle("Моя База 2"));
	});

	it("keeps a code typed by hand through title edits and group choices", async () => {
		const { isRepositoryNameTaken } = renderModal();

		type(codeField(), "manual-code");
		type(titleField(), "Другая База");
		expect(codeField().value).toBe("manual-code");

		await chooseGroup("gramax-test");
		expect(codeField().value).toBe("manual-code");

		await chooseGroup("other-group");
		expect(codeField().value).toBe("manual-code");
		expect(jest.mocked(isRepositoryNameTaken).mock.calls).toEqual([
			["gramax-test", "manual-code"],
			["other-group", "manual-code"],
		]);
	});

	it("lets the user replace a code the chosen group already has", async () => {
		const { connectStorage } = renderModal({
			isRepositoryNameTaken: jest.fn(async (_group: string, code: string) => code === "moya-baza"),
		});

		await chooseGroup("gramax-test");
		expect(screen.getByText(TAKEN_ERROR)).toBeTruthy();

		type(codeField(), "moya-baza-2");
		expect(screen.queryByText(TAKEN_ERROR)).toBeNull();
		expect(publishButton().disabled).toBe(false);

		fireEvent.click(publishButton());
		await waitFor(() => expect(connectStorage).toHaveBeenCalledWith("Моя База", "moya-baza-2", "gramax-test"));
	});

	it("shows the taken error when the server refuses the code on publish", async () => {
		renderModal({
			connectStorage: jest.fn(async () => ({
				success: false as const,
				errorCode: "REPOSITORY_ALREADY_EXISTS" as const,
			})),
		});

		await chooseGroup("gramax-test");
		fireEvent.click(publishButton());

		expect(await screen.findByText(TAKEN_ERROR)).toBeTruthy();
	});
});
