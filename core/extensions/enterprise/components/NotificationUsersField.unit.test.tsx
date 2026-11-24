import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import NotificationUsersField from "./NotificationUsersField";

const mockIsEnabledGetUsers = jest.fn();

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { value: { conf: { enterprise: { gesUrl: "https://ges.test" } } } },
}));

jest.mock("@core-ui/ContextServices/SourceDataService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { value: [] },
}));

jest.mock("@ext/enterprise/EnterpriseApi", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: jest.fn().mockImplementation(() => ({ isEnabledGetUsers: mockIsEnabledGetUsers, getUsers: jest.fn() })),
}));

const email = "reader@test.com";

const renderField = (value = []) => {
	const onChange = jest.fn();
	render(<NotificationUsersField onChange={onChange} value={value} />);
	return { onChange };
};

describe("NotificationUsersField", () => {
	describe("without an SSO connector", () => {
		beforeEach(() => mockIsEnabledGetUsers.mockResolvedValue(false));

		test("adds the typed email on Enter", async () => {
			const { onChange } = renderField();
			await waitFor(() => expect(mockIsEnabledGetUsers).toHaveBeenCalled());
			const input = screen.getByPlaceholderText("email-input-hint");

			fireEvent.change(input, { target: { value: email } });
			fireEvent.keyDown(input, { key: "Enter" });

			expect(onChange).toHaveBeenCalledWith([{ value: email, label: email }]);
		});

		test("adds another email to the ones already chosen", async () => {
			const { onChange } = renderField([{ value: "ivan@test.com", label: "ivan@test.com" }]);
			await waitFor(() => expect(mockIsEnabledGetUsers).toHaveBeenCalled());
			const input = screen.getByPlaceholderText("email-input-hint");

			fireEvent.change(input, { target: { value: email } });
			fireEvent.keyDown(input, { key: "Enter" });

			expect(onChange).toHaveBeenCalledWith([
				{ value: "ivan@test.com", label: "ivan@test.com" },
				{ value: email, label: email },
			]);
		});

		test("does not add text that is not an email or an email already chosen", async () => {
			const { onChange } = renderField([{ value: email, label: email }]);
			await waitFor(() => expect(mockIsEnabledGetUsers).toHaveBeenCalled());
			const input = screen.getByPlaceholderText("email-input-hint");

			fireEvent.change(input, { target: { value: "reader" } });
			fireEvent.keyDown(input, { key: "Enter" });
			fireEvent.change(input, { target: { value: "Reader@test.com" } });
			fireEvent.keyDown(input, { key: "Enter" });

			expect(onChange).not.toHaveBeenCalled();
		});
	});

	test("shows the user search when the SSO connector is enabled", async () => {
		mockIsEnabledGetUsers.mockResolvedValue(true);
		renderField();

		expect(await screen.findByText("notifications.mailing-list-search-users")).toBeTruthy();
		expect(screen.queryByPlaceholderText("email-input-hint")).toBeNull();
	});
});
