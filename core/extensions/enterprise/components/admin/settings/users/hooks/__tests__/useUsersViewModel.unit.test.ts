import type { MemberAggregate } from "@ext/enterprise/components/admin/settings/members/model/Member";
import { act, renderHook } from "@testing-library/react";
import { makeAggregate, makeGuest, makeUser } from "../../../__tests__/fixtures";
import { useUsersViewModel } from "../useUsersViewModel";

const mockSnapshot: { aggregate: MemberAggregate } = { aggregate: makeAggregate() };
const mockSettings = {
	ssoUsersEnabled: false,
	ssoUsersEagerList: false,
	ssoUsersRegistry: false,
	searchUsers: jest.fn(),
	settings: { workspace: { modules: { guests: true } } },
};
const mockAccessPage = { isLoading: false, retry: jest.fn(), tabError: null };
const mockApplyAndSave = jest.fn();

jest.mock("@ext/enterprise/components/admin/contexts/SettingsContext", () => ({
	useSettings: () => mockSettings,
}));

jest.mock("@ext/enterprise/components/admin/hooks/useAccessPage", () => ({
	useAccessPage: () => mockAccessPage,
}));

jest.mock("@ext/enterprise/components/admin/settings/members/hooks/useAccessSnapshot", () => ({
	useAccessSnapshot: () => ({ aggregate: mockSnapshot.aggregate, isLoading: false, applyAndSave: mockApplyAndSave }),
}));

const select = (result: { current: ReturnType<typeof useUsersViewModel> }, ids: string[]) =>
	act(() => result.current.data.setSelection(Object.fromEntries(ids.map((id) => [id, true]))));

describe("useUsersViewModel", () => {
	beforeEach(() => {
		mockSettings.ssoUsersEnabled = false;
		mockSettings.ssoUsersEagerList = false;
		mockSettings.ssoUsersRegistry = false;
		mockSettings.searchUsers.mockResolvedValue([]);
		mockApplyAndSave.mockReset();
		mockSnapshot.aggregate = makeAggregate({
			users: [makeUser("user@test.com")],
			guests: [makeGuest("guest@digital.gov.ru")],
		});
	});

	it.each([
		{ mode: "manual", enabled: false, registry: false, canAdd: true },
		{ mode: "database", enabled: true, registry: true, canAdd: true },
		{ mode: "directory", enabled: true, registry: false, canAdd: false },
		{ mode: "unknown", enabled: null, registry: false, canAdd: false },
	])("sets manual user creation to $canAdd in $mode mode", ({ enabled, registry, canAdd }) => {
		mockSettings.ssoUsersEnabled = enabled;
		mockSettings.ssoUsersEagerList = registry;
		mockSettings.ssoUsersRegistry = registry;

		const { result } = renderHook(() => useUsersViewModel());

		expect(result.current.data.canAddUser).toBe(canAdd);
	});

	it("leaves external readers out of bulk edit", () => {
		const { result } = renderHook(() => useUsersViewModel());
		select(result, ["user@test.com", "guest@digital.gov.ru"]);

		act(() => result.current.card.bulk.openSelected());

		expect(result.current.card.bulk.data?.map((user) => user.value)).toEqual(["user@test.com"]);
	});

	it("removes external access of an external reader listed as a user through a group", async () => {
		mockSnapshot.aggregate = makeAggregate({
			users: [makeUser("user@test.com"), makeUser("guest@digital.gov.ru")],
			guests: [makeGuest("guest@digital.gov.ru")],
		});
		const { result } = renderHook(() => useUsersViewModel());
		select(result, ["user@test.com", "guest@digital.gov.ru"]);

		await act(() => result.current.data.delete.confirm());

		expect(mockApplyAndSave).toHaveBeenCalledWith([
			{ kind: "removeUserEverywhere", userId: "user@test.com" },
			{ kind: "removeUserEverywhere", userId: "guest@digital.gov.ru" },
			{ kind: "removeGuestEverywhere", userId: "guest@digital.gov.ru" },
		]);
	});

	it("does not open bulk edit when only external readers are selected", () => {
		const { result } = renderHook(() => useUsersViewModel());
		select(result, ["guest@digital.gov.ru"]);

		act(() => result.current.card.bulk.openSelected());

		expect(result.current.card.bulk.isOpen).toBe(false);
	});
});
