import { useAgentSecretDraftStore } from "@ext/agent/components/store/AgentSecretDraftStore";
import { act, renderHook } from "@testing-library/react";
import { webcrypto } from "crypto";
import { useAgentSecrets } from "./useAgentSecrets";

Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true });

const mockListCall = jest.fn();
const mockSetCall = jest.fn();
const mockUpdateCall = jest.fn();
const mockDeleteCall = jest.fn();
let mockListStatus: "init" | "loading" | "done" = "loading";

jest.mock("@core-ui/hooks/useApi", () => ({
	RequestStatus: { Init: "init", Loading: "loading", Done: "done", Error: "error" },
	useDeferApi: (props: { url?: (api: Record<string, (...args: string[]) => string>) => string }) => {
		if (!props.url) return { call: mockDeleteCall };
		const endpoint = props.url({
			getAgentSecretsListUrl: () => "list",
			getAgentSecretsSetUrl: () => "set",
			getAgentSecretsUpdateUrl: () => "update",
			getAgentSecretsDeleteUrl: () => "delete",
		});
		if (endpoint === "list") return { call: mockListCall, status: mockListStatus };
		if (endpoint === "set") return { call: mockSetCall };
		if (endpoint === "update") return { call: mockUpdateCall };
		if (endpoint === "delete") return { call: mockDeleteCall };
		throw new Error(`useAgentSecrets.unit.test: unexpected endpoint "${endpoint}"`);
	},
}));

jest.mock("@ext/agent/components/utils/secret/useAgentSecretNames", () => ({
	addAgentSecretNameToCache: jest.fn(),
	removeAgentSecretNameFromCache: jest.fn(),
	renameAgentSecretNameInCache: jest.fn(),
}));

describe("useAgentSecrets — missing-secret draft consumption", () => {
	beforeEach(() => {
		mockListStatus = "loading";
		useAgentSecretDraftStore.getState().consumePendingDrafts();
	});

	test("does not consume pending drafts while the secret list is still loading", async () => {
		useAgentSecretDraftStore.getState().setPendingDrafts([{ key: "Ютрек", kind: "token", focus: "value" }]);

		const { result } = renderHook(() => useAgentSecrets());
		await act(async () => {});

		expect(result.current.fields).toHaveLength(0);
		expect(useAgentSecretDraftStore.getState().pendingDrafts).not.toEqual([]);
	});

	test("consumes a pending draft once loading finishes, prepending an unsaved draft row", async () => {
		useAgentSecretDraftStore.getState().setPendingDrafts([{ key: "Ютрек", kind: "token", focus: "value" }]);

		const { result, rerender } = renderHook(() => useAgentSecrets());
		await act(async () => {});

		mockListStatus = "done";
		rerender();

		expect(useAgentSecretDraftStore.getState().pendingDrafts).toEqual([]);
		expect(result.current.fields).toHaveLength(1);
		expect(result.current.secrets[0]).toMatchObject({ key: "Ютрек", kind: "token", savedKey: "", value: "" });
		expect(result.current.focusedDraftField).toBe("value");
		expect(result.current.focusedDraftRowId).toBe(result.current.secrets[0].id);
	});

	test("consumes several pending drafts at once, prepending a row for each and focusing only the first", async () => {
		useAgentSecretDraftStore.getState().setPendingDrafts([
			{ key: "Яндекс", kind: "token", focus: "value" },
			{ key: "Вконтакте", kind: "login", focus: "login" },
		]);

		const { result, rerender } = renderHook(() => useAgentSecrets());
		await act(async () => {});

		mockListStatus = "done";
		rerender();

		expect(useAgentSecretDraftStore.getState().pendingDrafts).toEqual([]);
		expect(result.current.fields).toHaveLength(2);
		expect(result.current.secrets).toMatchObject([
			{ key: "Яндекс", kind: "token", savedKey: "", value: "" },
			{ key: "Вконтакте", kind: "login", savedKey: "", login: "" },
		]);
		expect(result.current.focusedDraftField).toBe("value");
		expect(result.current.focusedDraftRowId).toBe(result.current.secrets[0].id);
	});

	test("does not add a duplicate row on further rerenders once a draft has been consumed", async () => {
		useAgentSecretDraftStore.getState().setPendingDrafts([{ key: "Ютрек", kind: "token", focus: "value" }]);

		const { result, rerender } = renderHook(() => useAgentSecrets());
		await act(async () => {});
		mockListStatus = "done";
		rerender();
		rerender();
		rerender();

		expect(result.current.fields).toHaveLength(1);
	});

	test("does not remount into a duplicate row: a second hook instance sees the already-cleared draft", async () => {
		useAgentSecretDraftStore.getState().setPendingDrafts([{ key: "Ютрек", kind: "token", focus: "value" }]);
		mockListStatus = "done";

		const { result: first } = renderHook(() => useAgentSecrets());
		await act(async () => {});
		expect(first.current.fields).toHaveLength(1);

		const { result: second } = renderHook(() => useAgentSecrets());
		await act(async () => {});
		expect(second.current.fields).toHaveLength(0);
	});

	test("does not create a duplicate row when a secret with the same (normalized) key already exists", async () => {
		const { result, rerender } = renderHook(() => useAgentSecrets());
		await act(async () => {});

		act(() => {
			result.current.form.reset({
				rows: [
					{
						id: "existing-1",
						key: "Ютрек",
						savedKey: "Ютрек",
						value: "old-token",
						kind: "token",
						login: "",
						url: "",
					},
				],
			});
		});
		useAgentSecretDraftStore.getState().setPendingDrafts([{ key: " Ютрек ", kind: "token", focus: "value" }]);
		mockListStatus = "done";
		rerender();

		expect(result.current.fields).toHaveLength(1);
		expect(result.current.secrets[0].id).toBe("existing-1");
		expect(useAgentSecretDraftStore.getState().pendingDrafts).toEqual([]);
		expect(result.current.focusedDraftRowId).toBe("existing-1");
	});

	test("addDraftSecret() with no arguments appends a plain empty row at the bottom", async () => {
		const { result } = renderHook(() => useAgentSecrets());
		await act(async () => {});

		act(() => {
			result.current.form.reset({ rows: [savedRow("row-1", "GitHub", "a")] });
		});
		act(() => {
			result.current.addDraftSecret();
		});

		expect(result.current.fields).toHaveLength(2);
		expect(result.current.secrets[0]).toMatchObject({ key: "GitHub", savedKey: "GitHub" });
		expect(result.current.secrets[1]).toMatchObject({ key: "", kind: "token", savedKey: "", value: "" });
		expect(result.current.focusedDraftRowId).toBe(result.current.secrets[1].id);
	});

	test("manually adding a row (the '+' button) focuses the key field", async () => {
		const { result } = renderHook(() => useAgentSecrets());
		await act(async () => {});

		act(() => {
			result.current.addDraftSecret();
		});

		expect(result.current.focusedDraftField).toBe("key");
		expect(result.current.focusedDraftRowId).toBe(result.current.secrets[0].id);
	});
});

const savedRow = (id: string, key: string, token: string) => ({
	id,
	key,
	savedKey: key,
	value: token,
	kind: "token" as const,
	login: "",
	url: "",
	savedSecret: { type: "token" as const, token },
});

describe("useAgentSecrets — save", () => {
	beforeEach(() => {
		mockListStatus = "loading";
		mockSetCall.mockReset();
		mockUpdateCall.mockReset();
		mockDeleteCall.mockReset();
	});

	test("does not save an already committed unchanged row", async () => {
		mockSetCall.mockResolvedValue({ ok: true });

		const { result } = renderHook(() => useAgentSecrets());
		await act(async () => {});

		act(() => {
			result.current.form.reset({ rows: [savedRow("row-1", "Ютрек", "a")] });
		});

		await expect(result.current.save()).resolves.toBe(true);
		expect(mockSetCall).not.toHaveBeenCalled();
	});

	test("saves a committed row whose value changed", async () => {
		mockSetCall.mockResolvedValue({ ok: true });

		const { result } = renderHook(() => useAgentSecrets());
		await act(async () => {});

		act(() => {
			result.current.form.reset({ rows: [{ ...savedRow("row-1", "Ютрек", "old"), value: "new" }] });
		});

		await expect(result.current.save()).resolves.toBe(true);
		expect(mockSetCall).toHaveBeenCalledTimes(1);
	});

	test("returns false when a row can't be committed (duplicate key)", async () => {
		mockSetCall.mockResolvedValue({ ok: true });

		const { result } = renderHook(() => useAgentSecrets());
		await act(async () => {});

		act(() => {
			result.current.form.reset({
				rows: [
					{ id: "row-1", key: "Ютрек", savedKey: "Ютрек", value: "a", kind: "token", login: "", url: "" },
					{ id: "row-2", key: "Ютрек", savedKey: "", value: "b", kind: "token", login: "", url: "" },
				],
			});
		});

		await expect(result.current.save()).resolves.toBe(false);
	});

	test("returns false and calls neither set nor update for a row with a value but no key", async () => {
		mockSetCall.mockResolvedValue({ ok: true });

		const { result } = renderHook(() => useAgentSecrets());
		await act(async () => {});

		act(() => {
			result.current.form.reset({
				rows: [{ id: "draft-1", key: "", savedKey: "", value: "secret", kind: "token", login: "", url: "" }],
			});
		});

		await expect(result.current.save()).resolves.toBe(false);
		expect(mockSetCall).not.toHaveBeenCalled();
		expect(mockUpdateCall).not.toHaveBeenCalled();
	});

	test("marks the key field itself invalid right after a single save call, not just on a later interaction", async () => {
		// Regression: committing used to trigger the row as an object path (`rows.${i}`), which
		// react-hook-form validates correctly but doesn't propagate onto the leaf field's own
		// fieldState — so the key input stayed visually valid until some later, unrelated interaction
		// happened to validate it directly. Committing must trigger the leaf path (`rows.${i}.key`).
		const { result } = renderHook(() => useAgentSecrets());
		await act(async () => {});

		act(() => {
			result.current.form.reset({
				rows: [{ id: "draft-1", key: "", savedKey: "", value: "secret", kind: "token", login: "", url: "" }],
			});
		});

		await act(async () => {
			await result.current.save();
		});

		expect(result.current.form.getFieldState("rows.0.key", result.current.form.formState).invalid).toBe(true);
	});

	test("doesn't overwrite the existing value when a new row duplicates its key", async () => {
		mockSetCall.mockResolvedValue({ ok: true });

		const { result } = renderHook(() => useAgentSecrets());
		await act(async () => {});

		act(() => {
			result.current.form.reset({
				rows: [
					savedRow("row-1", "GitHub", "old"),
					{ id: "row-2", key: "GitHub", savedKey: "", value: "new", kind: "token", login: "", url: "" },
				],
			});
		});

		await expect(result.current.save()).resolves.toBe(false);
		expect(mockSetCall).not.toHaveBeenCalled();
		expect(mockUpdateCall).not.toHaveBeenCalled();
	});

	test("returns true for a blank, untouched draft row — nothing to validate or commit", async () => {
		const { result } = renderHook(() => useAgentSecrets());
		await act(async () => {});

		act(() => {
			result.current.addDraftSecret();
		});

		await expect(result.current.save()).resolves.toBe(true);
		expect(mockSetCall).not.toHaveBeenCalled();
	});
});

describe("useAgentSecrets — changes wait for save", () => {
	beforeEach(() => {
		mockListStatus = "loading";
		mockListCall.mockReset();
		mockSetCall.mockReset();
		mockDeleteCall.mockReset();
	});

	test("does not load the list on mount, only when load() is called", async () => {
		mockListStatus = "init";
		const { result } = renderHook(() => useAgentSecrets());
		await act(async () => {});

		expect(mockListCall).not.toHaveBeenCalled();

		act(() => {
			result.current.load();
		});

		expect(mockListCall).toHaveBeenCalledTimes(1);
	});

	test("deleting a saved row removes it from the table but calls delete only on save", async () => {
		mockDeleteCall.mockResolvedValue({ ok: true });
		const { result } = renderHook(() => useAgentSecrets());
		await act(async () => {});

		act(() => {
			result.current.form.reset({ rows: [savedRow("row-1", "GitHub", "a")] });
		});
		act(() => {
			result.current.deleteSecret(0);
		});

		expect(result.current.fields).toHaveLength(0);
		expect(mockDeleteCall).not.toHaveBeenCalled();

		await act(async () => {
			await expect(result.current.save()).resolves.toBe(true);
		});

		expect(mockDeleteCall).toHaveBeenCalledTimes(1);
		expect(mockDeleteCall).toHaveBeenCalledWith({ opts: { body: JSON.stringify({ keys: ["GitHub"] }) } });
	});

	test("deleting multiple saved rows at once sends one batch delete request", async () => {
		mockDeleteCall.mockResolvedValue({ ok: true });
		const { result } = renderHook(() => useAgentSecrets());
		await act(async () => {});

		act(() => {
			result.current.form.reset({
				rows: [
					savedRow("row-1", "GitHub", "a"),
					savedRow("row-2", "GitLab", "b"),
					savedRow("row-3", "Jira", "c"),
				],
			});
		});
		act(() => {
			result.current.deleteSecret(0);
			result.current.deleteSecret(0);
			result.current.deleteSecret(0);
		});

		expect(result.current.fields).toHaveLength(0);

		await act(async () => {
			await expect(result.current.save()).resolves.toBe(true);
		});

		expect(mockDeleteCall).toHaveBeenCalledTimes(1);
		expect(mockDeleteCall).toHaveBeenCalledWith({
			opts: { body: JSON.stringify({ keys: ["GitHub", "GitLab", "Jira"] }) },
		});
		expect(result.current.isDirty).toBe(false);
	});

	test("returns false and keeps pending deletes when batch delete fails", async () => {
		mockDeleteCall.mockResolvedValue(undefined);
		const { result } = renderHook(() => useAgentSecrets());
		await act(async () => {});

		act(() => {
			result.current.form.reset({ rows: [savedRow("row-1", "GitHub", "a"), savedRow("row-2", "GitLab", "b")] });
		});
		act(() => {
			result.current.deleteSecret(0);
			result.current.deleteSecret(0);
		});

		await act(async () => {
			await expect(result.current.save()).resolves.toBe(false);
		});

		expect(result.current.isDirty).toBe(true);
	});

	test("strips trailing slash from url when saving a secret", async () => {
		mockSetCall.mockResolvedValue({ ok: true });
		const { result } = renderHook(() => useAgentSecrets());
		await act(async () => {});

		act(() => {
			result.current.form.reset({
				rows: [
					{
						id: "new-1",
						key: "confluence",
						savedKey: "",
						value: "tok",
						kind: "token",
						login: "",
						url: "https://confluence.example.com/",
					},
				],
			});
		});

		await act(async () => {
			await expect(result.current.save()).resolves.toBe(true);
		});
		expect(mockSetCall).toHaveBeenCalledWith({
			opts: {
				body: JSON.stringify({
					key: "confluence",
					secret: { type: "token", token: "tok", url: "https://confluence.example.com" },
				}),
			},
		});
	});

	test("isDirty is false for loaded rows and a blank draft, true after an edit or a delete", async () => {
		const { result } = renderHook(() => useAgentSecrets());
		await act(async () => {});

		act(() => {
			result.current.form.reset({ rows: [savedRow("row-1", "GitHub", "a"), savedRow("row-2", "GitLab", "b")] });
		});
		act(() => {
			result.current.addDraftSecret();
		});
		expect(result.current.isDirty).toBe(false);

		act(() => {
			result.current.form.setValue("rows.0.value", "changed");
		});
		expect(result.current.isDirty).toBe(true);

		act(() => {
			result.current.form.setValue("rows.0.value", "a");
			result.current.deleteSecret(1);
		});
		expect(result.current.isDirty).toBe(true);
	});

	test("isDirty resets after a successful save", async () => {
		mockSetCall.mockResolvedValue({ ok: true });
		const { result } = renderHook(() => useAgentSecrets());
		await act(async () => {});

		act(() => {
			result.current.form.reset({ rows: [{ ...savedRow("row-1", "GitHub", "old"), value: "new" }] });
		});
		expect(result.current.isDirty).toBe(true);

		await act(async () => {
			await result.current.save();
		});

		expect(result.current.isDirty).toBe(false);
	});
});

describe("useAgentSecrets — save keeps the store consistent", () => {
	type StoredSecret = { type: string; token?: string };
	let store: Record<string, StoredSecret>;

	beforeEach(() => {
		mockListStatus = "loading";
		mockDeleteCall.mockReset();
		mockSetCall.mockReset().mockImplementation(async ({ opts }: { opts: { body: string } }) => {
			const { key, secret } = JSON.parse(opts.body);
			store[key] = secret;
			return { ok: true };
		});
		mockUpdateCall.mockReset().mockImplementation(async ({ opts }: { opts: { body: string } }) => {
			const { oldKey, key, secret } = JSON.parse(opts.body);
			store = Object.fromEntries(Object.entries(store).map(([k, v]) => (k === oldKey ? [key, secret] : [k, v])));
			return { ok: true };
		});
	});

	const renderWithRows = async (rows: ReturnType<typeof savedRow>[]) => {
		const { result } = renderHook(() => useAgentSecrets());
		await act(async () => {});
		act(() => {
			result.current.form.reset({ rows });
		});
		return result;
	};

	test("a new row may take the name an existing row is renamed away from", async () => {
		store = { GitHub: { type: "token", token: "old" } };
		const result = await renderWithRows([
			{ ...savedRow("row-new", "GitHub", "new"), savedKey: "", savedSecret: undefined },
			{ ...savedRow("row-old", "GitHub", "old"), key: "GitHub-old" },
		] as ReturnType<typeof savedRow>[]);

		await act(async () => {
			await expect(result.current.save()).resolves.toBe(true);
		});

		expect(store).toEqual({
			GitHub: { type: "token", token: "new" },
			"GitHub-old": { type: "token", token: "old" },
		});
	});

	test("two rows can swap names", async () => {
		store = { A: { type: "token", token: "a" }, B: { type: "token", token: "b" } };
		const result = await renderWithRows([
			{ ...savedRow("row-a", "A", "a"), key: "B" },
			{ ...savedRow("row-b", "B", "b"), key: "A" },
		]);

		await act(async () => {
			await expect(result.current.save()).resolves.toBe(true);
		});

		expect(store).toEqual({ B: { type: "token", token: "a" }, A: { type: "token", token: "b" } });
	});

	test("an invalid row leaves the store untouched, pending deletes included", async () => {
		store = { GitHub: { type: "token", token: "a" }, GitLab: { type: "token", token: "b" } };
		const result = await renderWithRows([savedRow("row-1", "GitHub", "a"), savedRow("row-2", "GitLab", "b")]);
		act(() => {
			result.current.deleteSecret(0);
			result.current.addDraftSecret();
		});
		act(() => {
			result.current.form.setValue("rows.1.value", "no key");
		});

		await act(async () => {
			await expect(result.current.save()).resolves.toBe(false);
		});

		expect(mockDeleteCall).not.toHaveBeenCalled();
		expect(mockSetCall).not.toHaveBeenCalled();
		expect(mockUpdateCall).not.toHaveBeenCalled();
	});
});
