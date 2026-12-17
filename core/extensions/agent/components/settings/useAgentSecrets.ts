import Method from "@core-ui/ApiServices/Types/Method";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import { RequestStatus, useDeferApi } from "@core-ui/hooks/useApi";
import {
	addAgentSecretNameToCache,
	removeAgentSecretNameFromCache,
	renameAgentSecretNameInCache,
} from "@ext/agent/components/utils/secret/useAgentSecretNames";
import type { AgentSecret } from "@ext/agent/mcp/agentSecretStore";
import { normalizeSecretUrl } from "@ext/agent/mcp/secretUrl";
import { zodResolver } from "@hookform/resolvers/zod";
import { useCallback, useRef, useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { type AgentSecretsFormData, agentSecretsFormSchema, normalizeSecretKey, type SecretRow } from "./secretRow";
import { useAgentSecretDraftFocus } from "./useAgentSecretDraftFocus";

type SecretsListResponse = { secrets: Record<string, AgentSecret> };

const toAgentSecret = (row: Pick<SecretRow, "kind" | "login" | "value" | "url">): AgentSecret => {
	const url = normalizeSecretUrl(row.url);
	return row.kind === "login"
		? { type: "login", login: row.login, password: row.value, ...(url ? { url } : {}) }
		: { type: "token", token: row.value, ...(url ? { url } : {}) };
};

const areAgentSecretsEqual = (a: AgentSecret | undefined, b: AgentSecret): boolean => {
	if (!a || a.type !== b.type) return false;
	if (normalizeSecretUrl(a.url ?? "") !== normalizeSecretUrl(b.url ?? "")) return false;
	if (a.type === "login" && b.type === "login") return a.login === b.login && a.password === b.password;
	if (a.type === "token" && b.type === "token") return a.token === b.token;
	return false;
};

/** Untouched row — nothing entered anywhere yet, not worth validating or warning about. */
const isSecretRowBlank = (row: Pick<SecretRow, "key" | "login" | "value" | "url">): boolean =>
	!normalizeSecretKey(row.key) && !row.login.trim() && !row.value && !row.url.trim();

const isSecretRowChanged = (row: SecretRow): boolean =>
	!isSecretRowBlank(row) &&
	(normalizeSecretKey(row.key) !== row.savedKey || !areAgentSecretsEqual(row.savedSecret, toAgentSecret(row)));

export const useAgentSecrets = () => {
	const form = useForm<AgentSecretsFormData>({
		resolver: zodResolver(agentSecretsFormSchema),
		defaultValues: { rows: [] },
		mode: "onChange",
	});
	const { control } = form;
	// `keyName: "rhfKey"` keeps react-hook-form's own generated array key off of `SecretRow.id` — by
	// default it overwrites a field's `id` with its own generated one, which broke matching a row by id
	// (e.g. for autofocus) since the id callers set was silently replaced.
	const { fields, append, remove } = useFieldArray({ control, name: "rows", keyName: "rhfKey" });
	const secrets = useWatch({ control, name: "rows" });
	const commitPromisesRef = useRef(new Map<string, Promise<boolean>>());
	const [pendingDeleteKeys, setPendingDeleteKeys] = useState<string[]>([]);

	const { status, call: callList } = useDeferApi<SecretsListResponse>({
		url: (api) => api.getAgentSecretsListUrl(true),
		opts: { consumeError: true },
		onDone: (data) =>
			form.reset({
				rows: Object.entries(data?.secrets ?? {}).map(([key, secret]) => ({
					id: crypto.randomUUID(),
					key,
					savedKey: key,
					savedSecret: secret,
					value: secret.token ?? secret.password ?? "",
					kind: secret.type,
					login: secret.login ?? "",
					url: secret.url ?? "",
				})),
			}),
	});
	const isLoading = status === RequestStatus.Init || status === RequestStatus.Loading;

	const load = useCallback(() => {
		if (status === RequestStatus.Init) void callList();
	}, [status, callList]);

	const { call: callSet } = useDeferApi<{ ok: true }>({
		url: (api) => api.getAgentSecretsSetUrl(),
		opts: { method: Method.POST, mime: MimeTypes.json, consumeError: true },
	});

	const { call: callUpdate } = useDeferApi<{ ok: true }>({
		url: (api) => api.getAgentSecretsUpdateUrl(),
		opts: { method: Method.POST, mime: MimeTypes.json, consumeError: true },
	});

	const { call: callDelete } = useDeferApi<{ ok: true }>({
		url: (api) => api.getAgentSecretsDeleteUrl(),
		opts: { method: Method.POST, mime: MimeTypes.json, consumeError: true },
	});

	const { addDraftSecret, focusedDraftRowId, focusedDraftField, clearFocusedDraft } = useAgentSecretDraftFocus({
		form,
		append,
		isLoading,
	});

	const commitSecret = useCallback(
		async (index: number) => {
			const rowId = form.getValues(`rows.${index}.id`);
			if (!rowId) return true;

			const pendingCommit = commitPromisesRef.current.get(rowId);
			if (pendingCommit) return pendingCommit;

			const commitPromise = (async () => {
				const rows = form.getValues("rows");
				const rowIndex = rows.findIndex((r) => r.id === rowId);
				const row = rows[rowIndex];
				if (!row) return true;

				if (isSecretRowBlank(row)) return true;

				const key = normalizeSecretKey(row.key);
				const oldKey = row.savedKey;
				const secret = toAgentSecret(row);

				if (key === oldKey && areAgentSecretsEqual(row.savedSecret, secret)) {
					if (row.url !== (secret.url ?? "")) form.setValue(`rows.${rowIndex}.url`, secret.url ?? "");
					return true;
				}

				if (key !== oldKey) {
					if (oldKey) {
						const result = await callUpdate({
							opts: { body: JSON.stringify({ oldKey, key, secret }) },
						});
						if (!result) return false;
						renameAgentSecretNameInCache(oldKey, key);
					} else {
						const result = await callSet({ opts: { body: JSON.stringify({ key, secret }) } });
						if (!result) return false;
						addAgentSecretNameToCache(key);
					}

					const currentIndex = form.getValues("rows").findIndex((r) => r.id === rowId);
					if (currentIndex === -1) return true;
					form.setValue(`rows.${currentIndex}.key`, key);
					form.setValue(`rows.${currentIndex}.url`, secret.url ?? "");
					form.setValue(`rows.${currentIndex}.savedKey`, key);
					form.setValue(`rows.${currentIndex}.savedSecret`, secret);
					return true;
				}

				const result = await callSet({ opts: { body: JSON.stringify({ key, secret }) } });
				if (result) {
					const currentIndex = form.getValues("rows").findIndex((r) => r.id === rowId);
					if (currentIndex !== -1) {
						form.setValue(`rows.${currentIndex}.url`, secret.url ?? "");
						form.setValue(`rows.${currentIndex}.savedSecret`, secret);
					}
				}
				return Boolean(result);
			})();

			commitPromisesRef.current.set(rowId, commitPromise);
			try {
				return await commitPromise;
			} finally {
				commitPromisesRef.current.delete(rowId);
			}
		},
		[form, callUpdate, callSet],
	);

	const validateRows = useCallback(() => {
		const rows = form.getValues("rows");
		if (rows.length === 0) return Promise.resolve(true);
		return form.trigger(rows.map((_, index) => `rows.${index}.key` as const));
	}, [form]);

	const moveRenamedSecretsAside = useCallback(async () => {
		for (const row of form.getValues("rows")) {
			if (!row.savedKey || normalizeSecretKey(row.key) === row.savedKey) continue;
			const result = await callUpdate({
				opts: { body: JSON.stringify({ oldKey: row.savedKey, key: row.id, secret: toAgentSecret(row) }) },
			});
			if (!result) return false;
			renameAgentSecretNameInCache(row.savedKey, row.id);
			const index = form.getValues("rows").findIndex((r) => r.id === row.id);
			form.setValue(`rows.${index}.savedKey`, row.id);
		}
		return true;
	}, [form, callUpdate]);

	const commitAllSecrets = useCallback(async () => {
		const rows = form.getValues("rows");
		let allCommitted = true;
		for (const [_row, index] of rows.map((row, index) => [row, index] as const)) {
			const committed = await commitSecret(index);
			if (!committed) allCommitted = false;
		}
		return allCommitted;
	}, [form, commitSecret]);

	const deleteSecret = useCallback(
		(index: number) => {
			const row = form.getValues(`rows.${index}`);
			remove(index);
			const savedKey = row?.savedKey;
			if (savedKey) setPendingDeleteKeys((keys) => [...keys, savedKey]);
		},
		[form, remove],
	);

	const deletePendingSecrets = useCallback(async () => {
		const keysToDelete = pendingDeleteKeys;
		if (!keysToDelete.length) return true;
		const result = await callDelete({ opts: { body: JSON.stringify({ keys: keysToDelete }) } });
		if (!result) return false;
		const deleted = new Set(keysToDelete);
		for (const key of deleted) removeAgentSecretNameFromCache(key);
		setPendingDeleteKeys((prev) => prev.filter((k) => !deleted.has(k)));
		return true;
	}, [pendingDeleteKeys, callDelete]);

	const save = useCallback(async () => {
		if (!(await validateRows())) return false;
		if (!(await deletePendingSecrets())) return false;
		if (!(await moveRenamedSecretsAside())) return false;
		return commitAllSecrets();
	}, [validateRows, deletePendingSecrets, moveRenamedSecretsAside, commitAllSecrets]);

	const isDirty = pendingDeleteKeys.length > 0 || secrets.some(isSecretRowChanged);

	return {
		form,
		fields,
		secrets,
		isLoading,
		isDirty,
		load,
		addDraftSecret,
		deleteSecret,
		focusedDraftRowId,
		focusedDraftField,
		clearFocusedDraft,
		save,
	};
};

export type AgentSecrets = ReturnType<typeof useAgentSecrets>;
