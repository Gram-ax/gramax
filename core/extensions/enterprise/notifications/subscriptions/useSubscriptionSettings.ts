import FetchService from "@core-ui/ApiServices/FetchService";
import Method from "@core-ui/ApiServices/Types/Method";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import { ErrorCode } from "@ext/errorHandlers/model/ErrorCode";
import { type SetStateAction, useCallback, useEffect, useRef, useState } from "react";
import type { Subscriber, SubscriberCandidate, SubscriptionSelection, SubscriptionSettings } from "./types";
import { databaseNotConfigured } from "./types";

const notifyError = (error: Error) =>
	ErrorConfirmService.notify(new DefaultError(null, error, { errorCode: ErrorCode.CommandFailed }));

const withoutSelf = <T extends Subscriber>(subscribers: T[]): T[] =>
	subscribers.filter((subscriber) => !subscriber.isSelf);

const subscriberDifference = (left: Subscriber[], right: Subscriber[]) => {
	const keys = new Set(right.map(({ kind, value }) => `${kind}:${value}`));
	return left.filter(({ kind, value }) => !keys.has(`${kind}:${value}`));
};

type Draft = { settings: SubscriptionSettings; selection: SubscriptionSelection };

const updatedDraft = (value: SubscriptionSettings, previous: Draft | null): Draft => {
	const settings = {
		...value,
		subscribers: withoutSelf(value.subscribers),
	};
	const selection: SubscriptionSelection = {
		enabled: settings.enabled,
		includeComments: settings.includeComments,
	};
	for (const field of ["enabled", "includeComments"] as const) {
		if (previous && previous.selection[field] !== previous.settings[field])
			selection[field] = previous.selection[field];
	}
	if (settings.canManage) {
		selection.subscribers = settings.subscribers;
		if (previous?.selection.subscribers) {
			const removed = subscriberDifference(previous.settings.subscribers, previous.selection.subscribers);
			const added = subscriberDifference(previous.selection.subscribers, previous.settings.subscribers);
			selection.subscribers = [
				...subscriberDifference(settings.subscribers, removed),
				...subscriberDifference(added, settings.subscribers),
			];
		}
	}
	return { settings, selection };
};

export const hasSubscriptionChanges = (
	settings: SubscriptionSettings | null,
	selection: SubscriptionSelection | null,
) => {
	if (!settings || !selection) return false;
	const { enabled, includeComments, subscribers } = selection;
	if (enabled !== settings.enabled || includeComments !== settings.includeComments) return true;
	return (
		!!subscribers &&
		(subscribers.length !== settings.subscribers.length ||
			subscriberDifference(subscribers, settings.subscribers).length > 0)
	);
};

export const useSubscriptionSettings = (itemRefPath: string, enabled = true) => {
	const api = useApiUrlCreator();
	const [draft, setDraft] = useState<Draft | null>(null);
	const settings = draft?.settings ?? null;
	const selection = draft?.selection ?? null;
	const [status, setStatus] = useState<"loading" | "ready" | "failed" | typeof databaseNotConfigured>("loading");
	const [saving, setSaving] = useState(false);
	const previewId = useRef(0);
	const [revision, setRevision] = useState(0);

	const retry = useCallback(() => {
		setStatus("loading");
		setRevision((value) => value + 1);
	}, []);

	// biome-ignore lint/correctness/useExhaustiveDependencies: edits belong to this API and article only.
	useEffect(() => {
		setDraft(null);
	}, [api, itemRefPath, enabled]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: retry reloads the current article.
	useEffect(() => {
		if (!enabled) return;
		let active = true;
		++previewId.current;
		setStatus("loading");
		const load = async () => {
			const response = await FetchService.fetch<SubscriptionSettings | { reason: typeof databaseNotConfigured }>(
				api.subscriptionSettings(itemRefPath),
				undefined,
				MimeTypes.text,
				Method.POST,
				false,
			);
			const value = response.ok && (await response.json());
			if (!active) return;
			if (!value) return setStatus("failed");
			if ("reason" in value) return setStatus(value.reason);
			setDraft((previous) => updatedDraft(value, previous));
			setStatus("ready");
		};
		void load().catch(() => {
			if (active) setStatus("failed");
		});
		return () => {
			active = false;
		};
	}, [api, itemRefPath, revision, enabled]);

	const setSelection = (update: SetStateAction<SubscriptionSelection>) =>
		setDraft(
			(previous) =>
				previous && {
					...previous,
					selection: typeof update === "function" ? update(previous.selection) : update,
				},
		);

	const save = async () => {
		if (status !== "ready" || !settings?.legacyImported || !selection || saving) return false;
		const { subscribers, ...personal } = selection;
		const previous = settings.subscribers;
		const added = subscribers && subscriberDifference(subscribers, previous);
		const removed = subscribers && subscriberDifference(previous, subscribers);
		setSaving(true);
		try {
			const response = await FetchService.fetch<SubscriptionSettings>(
				api.subscriptionSettings(itemRefPath, "save"),
				JSON.stringify({
					...personal,
					...(added?.length && { subscribers: added }),
					...(removed?.length && { removeSubscribers: removed }),
				}),
				MimeTypes.json,
				Method.POST,
			);
			if (response.ok) {
				setDraft((current) =>
					current?.settings === settings
						? { ...current, settings: { ...settings, ...personal, subscribers: subscribers ?? previous } }
						: current,
				);
			}
			return response.ok;
		} finally {
			setSaving(false);
		}
	};

	const search = useCallback(
		async (query: string, kind: Subscriber["kind"]): Promise<SubscriberCandidate[]> => {
			const response = await FetchService.fetch<SubscriberCandidate[]>(
				api.subscriptionSettings(itemRefPath, "search", query, kind),
			);
			return response.ok ? withoutSelf(await response.json()) : [];
		},
		[api, itemRefPath],
	);

	const preview = async (subscribers: Subscriber[]) => {
		const id = ++previewId.current;
		setSelection((previous) => previous && { ...previous, subscribers });
		try {
			const response = await FetchService.fetch<Subscriber[]>(
				api.subscriptionSettings(itemRefPath, "preview"),
				JSON.stringify({ subscribers }),
				MimeTypes.json,
				Method.POST,
			);
			if (!response.ok) return;
			const result = await response.json();
			if (id === previewId.current)
				setSelection(
					(previous) =>
						previous && {
							...previous,
							subscribers: withoutSelf(result),
						},
				);
		} catch (error) {
			notifyError(error);
		}
	};
	return {
		preview,
		settings,
		selection,
		setSelection,
		loading: status === "loading",
		loadFailed: status === "failed" || status === databaseNotConfigured,
		databaseNotConfigured: status === databaseNotConfigured,
		saving,
		save,
		search,
		retry,
		notifyError,
	};
};
