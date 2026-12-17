import t from "@ext/localization/locale/translate";
import { act, fireEvent, renderHook, render as renderUi, screen } from "@testing-library/react";
import { makeAccess, makeAggregate, makeGroup, makeRepo, makeUser } from "../../../__tests__/fixtures";
import type { AccessChange } from "../../../members/model/AccessChange";
import type { UserMember } from "../../../members/model/Member";
import { useUserCard } from "../useUserCard";

const mockConnector = { ssoUsersEnabled: false, ssoUsersRegistry: false };
const mockSearchBranches = jest.fn();

jest.mock("@ext/enterprise/components/admin/contexts/SettingsContext", () => ({
	useSettings: () => ({
		settings: { resources: [] },
		searchBranches: mockSearchBranches,
		getUserRules: require("../../../members/model/roleRules").getUserRules,
		...mockConnector,
	}),
}));

beforeEach(() => {
	mockConnector.ssoUsersEnabled = false;
	mockConnector.ssoUsersRegistry = false;
	mockSearchBranches.mockReset().mockResolvedValue([]);
});

type RenderDeps = Parameters<typeof makeAggregate>[0];

const render = (user: UserMember | null, deps: RenderDeps = {}) => {
	const aggregate = makeAggregate(deps);
	const onApply = jest.fn().mockResolvedValue(true);
	const onClose = jest.fn();
	const result = renderHook(() => useUserCard({ user, aggregate, onApply, onClose }));
	return { ...result, onApply, onClose };
};

describe("useUserCard", () => {
	describe("archived group", () => {
		it("cannot be removed from the user: removing the selected groups leaves it in place", () => {
			const user = makeUser("u@test.com");
			const active = makeGroup("team");
			const archived = makeGroup("old", { isArchived: true });
			const { result } = render(user, {
				users: [user],
				groups: [active, archived],
				userToGroups: [["u@test.com", ["team", "old"]]],
			});

			act(() => result.current.group.setSelection({ team: true, old: true }));
			act(() => result.current.group.removeSelected());

			expect(result.current.group.rows.map((x) => x.id)).toEqual(["old"]);
		});
	});

	describe("create user", () => {
		it("grants access by the trimmed email before the user's first SSO sign-in in database mode", async () => {
			mockConnector.ssoUsersEnabled = true;
			mockConnector.ssoUsersRegistry = true;
			const { result, onApply } = render(null, { repos: [makeRepo("repo-1")] });

			act(() => {
				result.current.data.setEmail("  new@test.com  ");
				result.current.access.picker.picked([makeAccess("repo-1", "reader")]);
			});
			await act(() => result.current.form.submit());

			expect(onApply).toHaveBeenCalledWith([
				{ kind: "setUserAccess", userId: "new@test.com", resourceId: "repo-1", role: "reader" },
			]);
		});

		it.each(["reader", "editor"] as const)("calls onApply with setUserAccess for a new %s", async (role) => {
			const repo = makeRepo("repo-1");
			const { result, onApply } = render(null, {
				repos: [repo],
				editorLimit: { count: 3 },
				editors: [],
			});

			act(() => {
				result.current.data.setEmail("new@test.com");
			});
			act(() => {
				result.current.access.picker.picked([makeAccess("repo-1", role)]);
			});

			await act(async () => {
				await result.current.form.persist();
			});

			expect(onApply).toHaveBeenCalledWith([
				{ kind: "setUserAccess", userId: "new@test.com", resourceId: "repo-1", role },
			]);
		});
	});

	describe("create user with groups", () => {
		it("calls onApply with setUserGroups", async () => {
			const group = makeGroup("group-1");
			const { result, onApply } = render(null, {
				groups: [group],
				editorLimit: { count: 3 },
				editors: [],
			});

			act(() => {
				result.current.data.setEmail("new@test.com");
			});
			act(() => {
				result.current.group.picker.picked([group]);
			});

			await act(async () => {
				await result.current.form.persist();
			});

			expect(onApply).toHaveBeenCalledWith([
				{ kind: "setUserGroups", email: "new@test.com", groupIds: ["group-1"] },
			]);
		});
	});

	describe("add user access", () => {
		it("calls onApply with setUserAccess", async () => {
			const user = makeUser("user@test.com");
			const repo = makeRepo("repo-1");
			const { result, onApply } = render(user, {
				users: [user],
				repos: [repo],
			});

			act(() => {
				result.current.access.picker.picked([makeAccess("repo-1", "reader")]);
			});

			await act(async () => {
				await result.current.form.persist();
			});

			expect(onApply).toHaveBeenCalledWith([
				{ kind: "setUserAccess", userId: "user@test.com", resourceId: "repo-1", role: "reader" },
			]);
		});
	});

	describe("add user groups", () => {
		it("calls onApply with setUserGroups", async () => {
			const user = makeUser("user@test.com");
			const group = makeGroup("group-1");
			const { result, onApply } = render(user, {
				users: [user],
				groups: [group],
			});

			act(() => {
				result.current.group.picker.picked([group]);
			});

			await act(async () => {
				await result.current.form.persist();
			});

			expect(onApply).toHaveBeenCalledWith([
				{ kind: "setUserGroups", email: "user@test.com", groupIds: ["group-1"] },
			]);
		});
	});

	describe("grant editor", () => {
		it("calls onApply with setEditorSlots", async () => {
			const user = makeUser("user@test.com", { isEditor: false });
			const { result, onApply } = render(user, {
				users: [user],
				editors: [],
				editorLimit: { count: 3 },
			});

			act(() => {
				result.current.data.setIsEditor(true);
			});

			await act(async () => {
				await result.current.form.persist();
			});

			const editorChange = onApply.mock.calls[0][0].find((c: AccessChange) => c.kind === "setEditorSlots");
			expect(editorChange).toEqual({ kind: "setEditorSlots", editors: ["user@test.com"] });
		});
	});

	describe("revoke editor", () => {
		const renderEditor = () => {
			const user = makeUser("user@test.com", { isEditor: true });
			return render(user, {
				users: [user],
				repos: [makeRepo("repo-1"), makeRepo("repo-2"), makeRepo("repo-3"), makeRepo("repo-4")],
				editors: [user],
				editorLimit: { count: 3 },
				userAccesses: [
					[
						"user@test.com",
						[
							makeAccess("repo-1", "editor"),
							makeAccess("repo-2", "reader"),
							makeAccess("repo-3", "reviewer", ["main"]),
							makeAccess("repo-4", "catalogOwner"),
						],
					],
				],
			});
		};

		it("asks for confirmation listing repos where the user is editor or catalog owner", () => {
			const { result } = renderEditor();

			act(() => {
				result.current.data.setIsEditor(false);
			});

			expect(result.current.data.isEditor).toBe(true);
			expect(result.current.editorRevokeDialog.isOpen).toBe(true);
			expect(result.current.editorRevokeDialog.accesses.map((x) => x.resourceId)).toEqual(["repo-1", "repo-4"]);
		});

		it("demotes editor and catalog owner repos to reader on confirm and keeps reviewer", async () => {
			const { result, onApply } = renderEditor();

			act(() => {
				result.current.data.setIsEditor(false);
			});
			act(() => {
				result.current.editorRevokeDialog.onConfirm();
			});

			expect(result.current.data.isEditor).toBe(false);
			expect(result.current.editorRevokeDialog.isOpen).toBe(false);

			await act(async () => {
				await result.current.form.persist();
			});

			expect(onApply).toHaveBeenCalledWith([
				{ kind: "setEditorSlots", editors: [] },
				{ kind: "setUserAccess", userId: "user@test.com", resourceId: "repo-1", role: "reader" },
				{ kind: "setUserAccess", userId: "user@test.com", resourceId: "repo-4", role: "reader" },
			]);
		});

		it("keeps editor and accesses on cancel", async () => {
			const { result, onApply } = renderEditor();

			act(() => {
				result.current.data.setIsEditor(false);
			});
			act(() => {
				result.current.editorRevokeDialog.onCancel();
			});

			expect(result.current.data.isEditor).toBe(true);
			expect(result.current.editorRevokeDialog.isOpen).toBe(false);

			await act(async () => {
				await result.current.form.persist();
			});

			expect(onApply).not.toHaveBeenCalled();
		});

		it("revokes without confirmation when accesses are only reader or reviewer", () => {
			const user = makeUser("user@test.com", { isEditor: true });
			const { result } = render(user, {
				users: [user],
				repos: [makeRepo("repo-1"), makeRepo("repo-2")],
				editors: [user],
				editorLimit: { count: 3 },
				userAccesses: [
					["user@test.com", [makeAccess("repo-1", "reader"), makeAccess("repo-2", "reviewer", ["main"])]],
				],
			});

			act(() => {
				result.current.data.setIsEditor(false);
			});

			expect(result.current.data.isEditor).toBe(false);
			expect(result.current.editorRevokeDialog.isOpen).toBe(false);
		});

		it("allows only reader and reviewer roles after revoke", () => {
			const user = makeUser("user@test.com", { isEditor: true });
			const { result } = render(user, { users: [user], editors: [user], editorLimit: { count: 3 } });

			act(() => {
				result.current.data.setIsEditor(false);
			});

			expect(result.current.roleRules.disabledReason("reader")).toBeFalsy();
			expect(result.current.roleRules.disabledReason("reviewer")).toBeFalsy();
			expect(result.current.roleRules.disabledReason("editor")).toBeTruthy();
			expect(result.current.roleRules.disabledReason("catalogOwner")).toBeTruthy();
		});
	});

	describe("grant workspaceOwner", () => {
		it("calls onApply with setUserWorkspaceOwner owner=true", async () => {
			const user = makeUser("user@test.com", { isWorkspaceOwner: false });
			const repo = makeRepo("repo-1");
			const { result, onApply } = render(user, {
				users: [user],
				repos: [repo],
				editorLimit: { count: 0 },
				editors: [],
				userAccesses: [["user@test.com", [makeAccess("repo-1", "reader")]]],
			});

			act(() => {
				result.current.data.setWorkspaceOwner(true);
			});

			await act(async () => {
				await result.current.form.persist();
			});

			expect(onApply).toHaveBeenCalledWith([
				{ kind: "setUserWorkspaceOwner", userId: "user@test.com", owner: true },
			]);
		});
	});

	describe("change access role", () => {
		it("calls onApply with setUserAccess for changed role", async () => {
			const user = makeUser("user@test.com");
			const repo = makeRepo("repo-1");
			const { result, onApply } = render(user, {
				users: [user],
				repos: [repo],
				userAccesses: [["user@test.com", [makeAccess("repo-1", "reader")]]],
			});

			act(() => {
				result.current.access.picker.picked([makeAccess("repo-1", "editor")]);
			});

			await act(async () => {
				await result.current.form.persist();
			});

			expect(onApply).toHaveBeenCalledWith([
				{ kind: "setUserAccess", userId: "user@test.com", resourceId: "repo-1", role: "editor" },
			]);
		});
	});

	describe("change access branches", () => {
		it("loads and saves reviewer branches for the catalog in the edited row", async () => {
			const user = makeUser("user@test.com");
			const otherRepo = makeRepo("space/other");
			const repo = makeRepo("space/catalog");
			const { result, onApply } = render(user, {
				users: [user],
				repos: [otherRepo, repo],
				userAccesses: [
					[user.value, [makeAccess(otherRepo.id, "reader"), makeAccess(repo.id, "reviewer", ["main"])]],
				],
			});
			mockSearchBranches.mockResolvedValueOnce(["feature/docs"]).mockResolvedValueOnce(["release/next"]);
			const row = result.current.access.rows[1];
			const cell = result.current.access.columns.find((column) => column.id === "branches")?.cell;
			if (typeof cell !== "function") throw new Error("Missing branch cell");
			renderUi(cell({ row: { original: row } } as Parameters<typeof cell>[0]));

			fireEvent.click(screen.getByRole("combobox"));
			expect(await screen.findByText("feature/docs")).toBeTruthy();
			expect(mockSearchBranches).toHaveBeenNthCalledWith(
				1,
				repo.id,
				expect.objectContaining({ searchQuery: "" }),
			);

			fireEvent.change(screen.getByPlaceholderText(t("enterprise.admin.search")), {
				target: { value: "release" },
			});
			fireEvent.click(await screen.findByText("release/next"));
			expect(mockSearchBranches).toHaveBeenNthCalledWith(
				2,
				repo.id,
				expect.objectContaining({ searchQuery: "release" }),
			);

			await act(() => result.current.form.persist());
			expect(onApply).toHaveBeenCalledWith([
				{
					kind: "setUserAccess",
					userId: user.value,
					resourceId: repo.id,
					role: "reviewer",
					branches: ["main", "release/next"],
				},
			]);
		});

		it("calls onApply with setUserAccess including branches", async () => {
			const user = makeUser("user@test.com");
			const repo = makeRepo("repo-1");
			const { result, onApply } = render(user, {
				users: [user],
				repos: [repo],
				userAccesses: [["user@test.com", [makeAccess("repo-1", "reviewer", ["main"])]]],
			});

			act(() => {
				result.current.access.picker.picked([makeAccess("repo-1", "reviewer", ["main", "dev"])]);
			});

			await act(async () => {
				await result.current.form.persist();
			});

			expect(onApply).toHaveBeenCalledWith([
				{
					kind: "setUserAccess",
					userId: "user@test.com",
					resourceId: "repo-1",
					role: "reviewer",
					branches: ["main", "dev"],
				},
			]);
		});
	});

	describe("remove user", () => {
		it("does not produce changes from card (removal is separate removeUserEverywhere action)", async () => {
			const user = makeUser("user@test.com");
			const repo = makeRepo("repo-1");
			const { result, onApply } = render(user, {
				users: [user],
				repos: [repo],
				editorLimit: { count: 0 },
				editors: [],
				userAccesses: [["user@test.com", [makeAccess("repo-1", "reader")]]],
			});

			await act(async () => {
				const ok = await result.current.form.persist();
				expect(ok).toBe(true);
			});

			expect(onApply).not.toHaveBeenCalled();
		});
	});

	describe("editor places", () => {
		const everyPlaceTaken = {
			editorLimit: { count: 1 },
			editors: [makeUser("taken@test.com", { isEditor: true })],
		};

		it("run out at the limit of the license", () => {
			const { result } = render(null, everyPlaceTaken);

			expect(result.current.editorSlotsFull).toBe(true);
		});

		it("do not run out on a license without a limit, whatever count it carries", () => {
			const { result } = render(null, {
				...everyPlaceTaken,
				editorLimit: { ...everyPlaceTaken.editorLimit, unlimited: true },
			});

			expect(result.current.editorSlotsFull).toBe(false);
		});
	});

	describe("a user with no access", () => {
		const persistNewUser = async () => {
			const { result } = render(null, { editorLimit: { count: 3 }, editors: [] });
			act(() => {
				result.current.data.setEmail("new@test.com");
			});
			let ok = true;
			await act(async () => {
				ok = await result.current.form.persist();
			});
			return ok;
		};

		const persistSsoUser = async () => {
			const user = makeUser("ivanov@test.com", { isSso: true });
			const { result } = render(user, { users: [user], editorLimit: { count: 3 }, editors: [] });
			let ok = false;
			await act(async () => {
				ok = await result.current.form.persist();
			});
			return ok;
		};

		it("is refused when typed by hand in the users registry mode", async () => {
			mockConnector.ssoUsersEnabled = true;
			mockConnector.ssoUsersRegistry = true;

			expect(await persistNewUser()).toBe(false);
		});

		it("is kept when the users registry has them", async () => {
			mockConnector.ssoUsersEnabled = true;
			mockConnector.ssoUsersRegistry = true;

			expect(await persistSsoUser()).toBe(true);
		});

		it("is kept when typed by hand with a user directory", async () => {
			mockConnector.ssoUsersEnabled = true;

			expect(await persistNewUser()).toBe(true);
		});
	});
});
