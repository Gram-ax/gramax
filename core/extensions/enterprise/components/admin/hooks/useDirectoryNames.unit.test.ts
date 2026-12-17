import { act, renderHook } from "@testing-library/react";
import { useDirectoryNames } from "./useDirectoryNames";

const mockSearch = jest.fn();
jest.mock("@ext/enterprise/components/admin/contexts/SettingsContext", () => ({
	useSettings: () => ({ searchUsersByEmails: mockSearch }),
}));

describe("names from the user directory", () => {
	beforeEach(() => {
		mockSearch.mockReset();
	});

	test("asks the directory once a mail, in lower case, and names a person by any case of the mail", async () => {
		mockSearch.mockResolvedValue([{ email: "maria@bank.ru", name: "Мария Иванова" }]);
		const { result } = renderHook(() => useDirectoryNames());

		await act(() => result.current.learn(["Maria@bank.ru ", "oleg@bank.ru"]));
		await act(() => result.current.learn(["maria@bank.ru"]));

		expect(mockSearch.mock.calls).toEqual([[["maria@bank.ru", "oleg@bank.ru"]]]);
		expect(result.current.nameOf("MARIA@bank.ru")).toBe("Мария Иванова");
		expect(result.current.nameOf("oleg@bank.ru")).toBe("");
	});

	test("stores trimmed full names and ignores names equal to email", async () => {
		mockSearch.mockResolvedValue([
			{ email: "ivanov@company.ru", name: "  Иванов Иван  " },
			{ email: "ldap-nocn@company.ru", name: "LDAP-NOCN@company.ru" },
			{ email: "blank@company.ru", name: "   " },
		]);
		const { result } = renderHook(() => useDirectoryNames());

		await act(() => result.current.learn(["ivanov@company.ru", "ldap-nocn@company.ru", "blank@company.ru"]));

		expect(result.current.nameOf("IVANOV@company.ru")).toBe("Иванов Иван");
		expect(result.current.nameOf("ldap-nocn@company.ru")).toBe("");
		expect(result.current.nameOf("blank@company.ru")).toBe("");
	});
});
