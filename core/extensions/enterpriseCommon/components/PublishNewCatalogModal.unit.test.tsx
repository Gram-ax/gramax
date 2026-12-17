import { getRepositoryNameByTitle } from "@ext/enterpriseCommon/logic/Catalog/getRepositoryNameByTitle";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps } from "react";
import { PublishNewCatalogModal } from "./PublishNewCatalogModal";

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

const TAKEN_ERROR = "enterprise-cloud.forms.publish-new-catalog.repository-name-taken";
const TITLE_TAKEN_ERROR = "forms.catalog-edit-props.props.title.already-exists";
const NAME_CHECK_ERROR = "enterprise-cloud.forms.publish-new-catalog.name-check-failed";
const RETRY_LABEL = "retry";

const renderModal = ({
	connectStorage = jest.fn(async () => ({ success: true as const })),
	isRepositoryNameAvailable = jest.fn(async () => true),
	askGroup = true,
	initialCatalogTitleAvailable = true,
	isCatalogTitleAvailable = async () => true,
	initialRepositoryName = "moya-baza",
	initialRepositoryNameTaken,
	hasConfiguredRepositoryName,
}: {
	connectStorage?: ComponentProps<typeof PublishNewCatalogModal>["connectStorage"];
	isRepositoryNameAvailable?: ComponentProps<typeof PublishNewCatalogModal>["isRepositoryNameAvailable"];
	askGroup?: boolean;
	initialCatalogTitleAvailable?: boolean | null;
	isCatalogTitleAvailable?: (title: string) => Promise<boolean | undefined>;
	initialRepositoryName?: string;
	initialRepositoryNameTaken?: boolean;
	hasConfiguredRepositoryName?: boolean;
} = {}) => {
	render(
		<PublishNewCatalogModal
			askGroup={askGroup}
			connectStorage={connectStorage}
			groupSource={askGroup ? ({} as GitSourceData) : undefined}
			hasConfiguredRepositoryName={hasConfiguredRepositoryName}
			initialCatalogTitle="Моя База"
			initialCatalogTitleAvailable={initialCatalogTitleAvailable}
			initialRepositoryName={initialRepositoryName}
			initialRepositoryNameTaken={initialRepositoryNameTaken}
			isCatalogTitleAvailable={isCatalogTitleAvailable}
			isRepositoryNameAvailable={isRepositoryNameAvailable}
			onClose={jest.fn()}
		/>,
	);
	return { connectStorage, isRepositoryNameAvailable };
};

const titleField = () => screen.getByLabelText<HTMLInputElement>("forms.catalog-edit-props.props.title.name");
const codeField = () =>
	screen.getByLabelText<HTMLInputElement>("enterprise-cloud.forms.publish-new-catalog.repository-name", {
		exact: false,
	});
const publishButton = () => screen.getByRole<HTMLButtonElement>("button", { name: "enterprise-cloud.buttons.publish" });

const type = (field: HTMLInputElement, value: string) => fireEvent.change(field, { target: { value } });

const chooseGroup = (group: string) => fireEvent.click(screen.getByRole("button", { name: group }));
const chooseGroupAndWait = async () => {
	chooseGroup("gramax-test");
	await waitFor(() => expect(publishButton().disabled).toBe(false));
};

describe("PublishNewCatalogModal", () => {
	it.each(["repositoryName", "catalogTitle"] as const)(
		"ignores an old name check after editing %s while the request is in flight",
		async (field) => {
			let finishCheck: (available: boolean) => void;
			const isRepositoryNameAvailable = jest
				.fn(async () => true)
				.mockImplementationOnce(
					() =>
						new Promise<boolean>((resolve) => {
							finishCheck = resolve;
						}),
				);
			const { connectStorage } = renderModal({ isRepositoryNameAvailable });
			fireEvent.click(screen.getByRole("button", { name: "gramax-test" }));
			await waitFor(() => expect(isRepositoryNameAvailable).toHaveBeenCalledWith("moya-baza", "gramax-test"));
			await act(async () => {
				type(field === "repositoryName" ? codeField() : titleField(), "Free Name");
			});
			const newCode = codeField().value;
			await act(async () => {
				finishCheck(false);
			});
			expect(screen.queryByText(TAKEN_ERROR)).toBeNull();
			expect(publishButton().disabled).toBe(true);
			await waitFor(() => expect(publishButton().disabled).toBe(false));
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

		await chooseGroupAndWait();
		fireEvent.click(publishButton());

		await waitFor(() => expect(connectStorage).toHaveBeenCalledWith("Моя База", "moya-baza", "gramax-test"));
	});

	it("rewrites the code from the title while the user has not edited the code", () => {
		renderModal();

		type(titleField(), "Моя База 2");

		expect(codeField().value).toBe(getRepositoryNameByTitle("Моя База 2"));
	});

	it("checks and publishes the name from catalog settings after changing the title", async () => {
		const { connectStorage, isRepositoryNameAvailable } = renderModal({
			initialRepositoryName: "team-docs",
			hasConfiguredRepositoryName: true,
		});
		type(titleField(), "Другая База");
		expect(codeField().value).toBe("team-docs");
		await chooseGroupAndWait();
		expect(isRepositoryNameAvailable).toHaveBeenCalledWith("team-docs", "gramax-test");
		fireEvent.click(publishButton());
		await waitFor(() => expect(connectStorage).toHaveBeenCalledWith("Другая База", "team-docs", "gramax-test"));
	});

	it("shows a known repository name conflict immediately and checks a replacement", async () => {
		const { isRepositoryNameAvailable } = renderModal({
			askGroup: false,
			initialRepositoryName: "team-docs",
			initialRepositoryNameTaken: true,
		});
		expect(await screen.findByText(TAKEN_ERROR)).toBeTruthy();
		expect(publishButton().disabled).toBe(true);
		expect(isRepositoryNameAvailable).not.toHaveBeenCalled();

		type(codeField(), "other-docs");
		await waitFor(() => expect(publishButton().disabled).toBe(false));
		expect(isRepositoryNameAvailable).toHaveBeenCalledWith("other-docs", undefined);
	});

	it("keeps a code typed by hand through title edits and group choices", async () => {
		const { isRepositoryNameAvailable } = renderModal();

		type(codeField(), "manual-code");
		type(titleField(), "Другая База");
		expect(codeField().value).toBe("manual-code");

		chooseGroup("gramax-test");
		expect(codeField().value).toBe("manual-code");

		await waitFor(() => expect(isRepositoryNameAvailable).toHaveBeenCalledWith("manual-code", "gramax-test"));
		chooseGroup("other-group");
		expect(codeField().value).toBe("manual-code");
		await waitFor(() =>
			expect(jest.mocked(isRepositoryNameAvailable).mock.calls).toEqual([
				["manual-code", "gramax-test"],
				["manual-code", "other-group"],
			]),
		);
	});

	it("lets the user replace a code the chosen group already has", async () => {
		const isRepositoryNameAvailable = jest.fn(async (code: string) => code !== "moya-baza");
		const { connectStorage } = renderModal({ isRepositoryNameAvailable });

		chooseGroup("gramax-test");
		expect(await screen.findByText(TAKEN_ERROR)).toBeTruthy();
		expect(publishButton().disabled).toBe(true);

		type(codeField(), "moya-baza-2");
		expect(screen.queryByText(TAKEN_ERROR)).toBeNull();
		expect(publishButton().disabled).toBe(true);
		await waitFor(() => expect(publishButton().disabled).toBe(false));

		fireEvent.click(publishButton());
		await waitFor(() => expect(connectStorage).toHaveBeenCalledWith("Моя База", "moya-baza-2", "gramax-test"));
		expect(isRepositoryNameAvailable).toHaveBeenCalledTimes(2);
	});

	it.each([true, false])("checks an edited repository name after a pause (group picker: %s)", async (askGroup) => {
		jest.useFakeTimers();
		try {
			const isRepositoryNameAvailable = jest.fn(async (name: string) => name !== "taken");
			renderModal({ askGroup, isRepositoryNameAvailable });

			if (askGroup) {
				await act(async () => type(codeField(), "draft-without-group"));
				await act(() => jest.advanceTimersByTimeAsync(500));
				expect(isRepositoryNameAvailable).not.toHaveBeenCalled();
				fireEvent.click(screen.getByRole("button", { name: "gramax-test" }));
				await act(() => jest.advanceTimersByTimeAsync(500));
				isRepositoryNameAvailable.mockClear();
			}

			await act(async () => type(codeField(), "draft"));
			await act(() => jest.advanceTimersByTimeAsync(499));
			await act(async () => type(codeField(), "taken"));
			await act(() => jest.advanceTimersByTimeAsync(499));
			expect(isRepositoryNameAvailable).not.toHaveBeenCalled();
			expect(publishButton().disabled).toBe(true);

			await act(() => jest.advanceTimersByTimeAsync(1));
			expect(isRepositoryNameAvailable).toHaveBeenCalledTimes(1);
			expect(isRepositoryNameAvailable).toHaveBeenCalledWith("taken", askGroup ? "gramax-test" : undefined);
			expect(screen.getByText(TAKEN_ERROR)).toBeTruthy();

			await act(async () => type(codeField(), "free"));
			expect(screen.queryByText(TAKEN_ERROR)).toBeNull();
			await act(() => jest.advanceTimersByTimeAsync(500));
			expect(publishButton().disabled).toBe(false);
		} finally {
			jest.useRealTimers();
		}
	});

	it("shows an indicator only for a check that is still pending after 750 ms", async () => {
		jest.useFakeTimers();
		try {
			let finishRepositoryCheck: (available: boolean) => void;
			const isRepositoryNameAvailable = () =>
				new Promise<boolean>((resolve) => {
					finishRepositoryCheck = resolve;
				});
			renderModal({ askGroup: false, isRepositoryNameAvailable, isCatalogTitleAvailable: async () => true });

			await act(async () => type(titleField(), "Documents"));
			await act(() => jest.advanceTimersByTimeAsync(749));
			expect(screen.queryByRole("status", { name: "checking" })).toBeNull();

			await act(() => jest.advanceTimersByTimeAsync(1));
			expect(screen.getByRole("status", { name: "checking" })).toBeTruthy();
			expect(publishButton().disabled).toBe(true);

			await act(async () => finishRepositoryCheck(false));
			expect(screen.queryByRole("status", { name: "checking" })).toBeNull();
			expect(screen.getByText(TAKEN_ERROR)).toBeTruthy();
			expect(publishButton().disabled).toBe(true);
		} finally {
			jest.useRealTimers();
		}
	});

	it("keeps publication disabled until an unconfirmed name has been checked successfully", async () => {
		const isRepositoryNameAvailable = jest.fn(async () => true).mockResolvedValueOnce(undefined);
		renderModal({ askGroup: false, isRepositoryNameAvailable });
		expect(publishButton().disabled).toBe(true);

		expect(await screen.findByText(NAME_CHECK_ERROR)).toBeTruthy();
		expect(publishButton().disabled).toBe(true);
		fireEvent.click(screen.getByRole("button", { name: RETRY_LABEL }));
		expect(publishButton().disabled).toBe(true);

		await waitFor(() => expect(publishButton().disabled).toBe(false));
		expect(isRepositoryNameAvailable).toHaveBeenCalledTimes(2);
	});

	it("shows the taken error when the server refuses the code on publish", async () => {
		renderModal({
			connectStorage: jest.fn(async () => ({
				success: false as const,
				errorCode: "REPOSITORY_ALREADY_EXISTS" as const,
			})),
		});

		await chooseGroupAndWait();
		fireEvent.click(publishButton());

		expect(await screen.findByText(TAKEN_ERROR)).toBeTruthy();
	});

	it("shows a title conflict from automatic publication until the title changes", () => {
		renderModal({ initialCatalogTitleAvailable: false });

		expect(screen.getByText(TITLE_TAKEN_ERROR)).toBeTruthy();
		type(codeField(), "other-code");
		expect(screen.getByText(TITLE_TAKEN_ERROR)).toBeTruthy();
		type(titleField(), "Unique title");
		expect(screen.queryByText(TITLE_TAKEN_ERROR)).toBeNull();
	});

	it("disables publication if the server finds a title conflict after a successful check", async () => {
		const isCatalogTitleAvailable = jest.fn(async () => true);
		renderModal({
			isCatalogTitleAvailable,
			connectStorage: jest.fn(async () => ({
				success: false as const,
				errorCode: "CATALOG_TITLE_ALREADY_EXISTS" as const,
			})),
		});

		chooseGroup("gramax-test");
		type(titleField(), "Documents");
		expect(publishButton().disabled).toBe(true);
		await waitFor(() => expect(publishButton().disabled).toBe(false));
		fireEvent.click(publishButton());

		expect(await screen.findByText(TITLE_TAKEN_ERROR)).toBeTruthy();
		expect(screen.queryByText(TAKEN_ERROR)).toBeNull();
		expect(isCatalogTitleAvailable).toHaveBeenCalledWith("Documents");
		expect(publishButton().disabled).toBe(true);
	});

	it("allows retrying a title check that failed on submit while keeping both names", async () => {
		jest.useFakeTimers();
		try {
			const isCatalogTitleAvailable = jest.fn(async (_title: string) => true);
			renderModal({
				isCatalogTitleAvailable,
				connectStorage: jest.fn(async () => ({
					success: false as const,
					errorCode: "CATALOG_TITLE_CHECK_FAILED" as const,
				})),
			});
			type(titleField(), "Documents");
			type(codeField(), "manual-code");
			chooseGroup("gramax-test");
			await act(() => jest.advanceTimersByTimeAsync(500));
			expect(publishButton().disabled).toBe(false);
			fireEvent.click(publishButton());

			const error = await screen.findByText(NAME_CHECK_ERROR);
			expect(titleField().compareDocumentPosition(error)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
			expect(error.compareDocumentPosition(codeField())).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
			expect(titleField().value).toBe("Documents");
			expect(codeField().value).toBe("manual-code");
			expect(publishButton().disabled).toBe(true);
			fireEvent.click(screen.getByRole("button", { name: RETRY_LABEL }));

			await act(() => jest.advanceTimersByTimeAsync(500));
			expect(publishButton().disabled).toBe(false);
			expect(isCatalogTitleAvailable.mock.calls).toEqual([["Documents"], ["Documents"]]);
		} finally {
			jest.useRealTimers();
		}
	});

	it("shows one message for both failed checks and retries both names", async () => {
		const isCatalogTitleAvailable = jest.fn(async () => true).mockResolvedValueOnce(undefined);
		const isRepositoryNameAvailable = jest.fn(async () => true).mockResolvedValueOnce(undefined);
		renderModal({ askGroup: false, isCatalogTitleAvailable, isRepositoryNameAvailable });
		type(titleField(), "Documents");

		expect(await screen.findByText(NAME_CHECK_ERROR)).toBeTruthy();
		expect(publishButton().disabled).toBe(true);
		fireEvent.click(screen.getByRole("button", { name: RETRY_LABEL }));

		await waitFor(() => expect(publishButton().disabled).toBe(false));
		expect(isCatalogTitleAvailable.mock.calls).toEqual([["Documents"], ["Documents"]]);
		expect(isRepositoryNameAvailable.mock.calls).toEqual([
			["documents", undefined],
			["documents", undefined],
		]);
	});

	it("checks the title after typing and blocks publication before submitting a duplicate", async () => {
		const checkTitle = jest.fn(async (title: string) => title !== "Documents");
		const { connectStorage } = renderModal({ isCatalogTitleAvailable: checkTitle });
		chooseGroup("gramax-test");

		type(titleField(), "Documents");
		expect(publishButton().disabled).toBe(true);
		expect(checkTitle).not.toHaveBeenCalled();
		expect(await screen.findByText(TITLE_TAKEN_ERROR)).toBeTruthy();
		expect(publishButton().disabled).toBe(true);
		expect(connectStorage).not.toHaveBeenCalled();

		type(titleField(), "Other title");
		expect(screen.queryByText(TITLE_TAKEN_ERROR)).toBeNull();
		expect(publishButton().disabled).toBe(true);
		await waitFor(() => expect(publishButton().disabled).toBe(false));
	});
});
