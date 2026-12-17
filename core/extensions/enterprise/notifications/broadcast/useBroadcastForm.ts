import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import BroadcastClient from "@ext/enterprise/notifications/broadcast/BroadcastClient";
import {
	BROADCAST_TEXT_LIMITS,
	type BroadcastAccessDenied,
	type BroadcastArticleOption,
	type BroadcastPreviewResult,
	CONFIRM_RECIPIENTS,
	type SendBroadcastRequest,
	type SentBroadcast,
} from "@ext/enterprise/notifications/broadcast/types";
import t from "@ext/localization/locale/translate";
import type { SearchSelectOption } from "@ui-kit/MultiSelect";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Subscriber } from "../subscriptions/types";
import { useBroadcastAvailability } from "./useBroadcastAvailability";

const PREVIEW_DELAY_MS = 300;

export type BroadcastFormErrors = { groups?: string; title?: string; body?: string; articles?: string };

const idsOf = (options: Pick<SearchSelectOption, "value">[]) => options.map(({ value }) => String(value));

const requiredErrorsOf = (hasRecipients: boolean, title: string, hasArticle: boolean): BroadcastFormErrors => ({
	...(!hasRecipients && { groups: t("notifications.broadcast.errors.groups") }),
	...(!title.trim() && { title: t("notifications.broadcast.errors.title") }),
	...(!hasArticle && { articles: t("notifications.broadcast.errors.articles") }),
});

const useArticleOptions = (client: BroadcastClient, catalogName: string, enabled: boolean) => {
	const [options, setOptions] = useState<BroadcastArticleOption[] | null>(null);
	useEffect(() => {
		if (!enabled) {
			setOptions(null);
			return;
		}
		let stale = false;
		void client.articles(catalogName).then((options) => !stale && setOptions(options));
		return () => {
			stale = true;
		};
	}, [client, catalogName, enabled]);
	return options;
};

const usePreview = (
	client: BroadcastClient,
	catalogName: string,
	groups: string[],
	users: string[],
	articles: string[],
	enabled: boolean,
) => {
	const [result, setResult] = useState<{ key: string; preview: BroadcastPreviewResult | null } | null>(null);
	const key = JSON.stringify([catalogName, groups, users, articles]);
	const requested = enabled && (groups.length > 0 || users.length > 0 || articles.length > 0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for the selection
	useEffect(() => {
		if (!requested) return setResult(null);
		let stale = false;
		const timer = setTimeout(() => {
			void client
				.preview({ catalogName, groups, ...(users.length && { users }), articles })
				.then(
					(result) => !stale && setResult({ key, preview: result && !("problem" in result) ? result : null }),
				);
		}, PREVIEW_DELAY_MS);
		return () => {
			stale = true;
			clearTimeout(timer);
		};
	}, [client, catalogName, key, requested]);
	return {
		preview: requested && result?.key === key ? result.preview : null,
		loading: requested && result?.key !== key,
		updatePreview: (preview: BroadcastPreviewResult) => setResult({ key, preview }),
	};
};

export const useBroadcastForm = (catalogName: string, onSent: (sent: SentBroadcast) => void) => {
	const apiUrlCreator = useApiUrlCreator();
	const client = useMemo(() => new BroadcastClient(apiUrlCreator), [apiUrlCreator]);
	const branch = useBroadcastAvailability(catalogName);
	const enabled = branch.availability.status === "allowed";
	const articleOptions = useArticleOptions(client, catalogName, enabled);
	const articlesByPath = useMemo(
		() => new Map(articleOptions?.map((item) => [item.refPath, item])),
		[articleOptions],
	);
	const [users, setUsers] = useState<Subscriber[]>([]);
	const userMails = users.map(({ value }) => value);
	const [groups, setGroups] = useState<Subscriber[]>([]);
	const [article, setArticle] = useState<BroadcastArticleOption | null>(null);
	const articlePaths = article ? [article.refPath] : [];
	const [title, setTitle] = useState("");
	const [body, setBody] = useState("");
	const [submitAttempts, setSubmitAttempts] = useState(0);
	const [confirmation, setConfirmation] = useState<{ recipients: number; request: SendBroadcastRequest } | null>(
		null,
	);
	const [publicationWarning, setPublicationWarning] = useState<{
		request: SendBroadcastRequest;
		recipients: number;
		kind: "changed" | "unpublished" | "republished";
	} | null>(null);
	const operation = useRef<{ signature: string; id: string } | null>(null);
	const [sending, setSending] = useState(false);
	const submitInFlight = useRef(false);
	const unresolved = useRef<SendBroadcastRequest | null>(null);
	const [issue, setIssue] = useState<{ message: string; retry?: boolean } | null>(null);

	const reset = () => {
		setUsers([]);
		setGroups([]);
		setArticle(null);
		setTitle("");
		setBody("");
		setSubmitAttempts(0);
		setConfirmation(null);
		setPublicationWarning(null);
		setIssue(null);
		operation.current = null;
		unresolved.current = null;
	};

	const showDenied = ({ groups: deniedGroups, users: deniedUsers }: BroadcastAccessDenied["accessDenied"]) => {
		const names = [
			...deniedGroups.map((id) => groups.find(({ value }) => value === id)?.name || id),
			...deniedUsers.map((mail) => users.find(({ value }) => value.toLowerCase() === mail)?.name || mail),
		];
		setIssue({ message: t("notifications.broadcast.error.recipient-access", { names: names.join(", ") }) });
	};
	const {
		preview,
		loading: previewLoading,
		updatePreview,
	} = usePreview(client, catalogName, idsOf(groups), userMails, articlePaths, enabled);

	const requiredErrors = requiredErrorsOf(groups.length > 0 || users.length > 0, title, !!article);
	const lengthErrors: BroadcastFormErrors = {};
	if (title.length > BROADCAST_TEXT_LIMITS.title)
		lengthErrors.title = t("notifications.broadcast.errors.title-length", { limit: BROADCAST_TEXT_LIMITS.title });
	if (body.length > BROADCAST_TEXT_LIMITS.body)
		lengthErrors.body = t("notifications.broadcast.errors.text-length", { limit: BROADCAST_TEXT_LIMITS.body });
	const tooLong = !!(lengthErrors.title || lengthErrors.body);

	const searchGroups = useCallback(
		async (query: string) =>
			(await client.groups(catalogName, query)).map(({ id, name, hasAccess }) => ({
				kind: "group" as const,
				value: id,
				name,
				hasAccess,
			})),
		[client, catalogName],
	);

	const searchUsers = useCallback((query: string) => client.users(catalogName, query), [client, catalogName]);

	const loadArticleOptions = useCallback(
		async ({ searchQuery }: { searchQuery: string }) => {
			const words = searchQuery.toLowerCase().trim().split(/\s+/);
			return {
				options: (articleOptions ?? [])
					.filter(({ title, breadcrumb = [] }) => {
						const text = [...breadcrumb, title].join(" ").toLowerCase();
						return words.every((word) => text.includes(word));
					})
					// The UI kit uses label as its selection key. Titles can repeat within a catalog.
					.map(({ refPath }) => ({ value: refPath, label: refPath })),
			};
		},
		[articleOptions],
	);

	const send = async (request: SendBroadcastRequest) => {
		setIssue(null);
		setConfirmation(null);
		setSending(true);
		try {
			// GES checks the operation ID before resolving the current audience. Look up an
			// interrupted send before retrying, even if the publication or its ACL has changed.
			const previous =
				unresolved.current?.operationId === request.operationId
					? await client.status(catalogName, request.operationId)
					: null;
			let response = previous?.broadcast ?? (await client.send(request));
			unresolved.current = null;
			if (!response) {
				unresolved.current = request;
				response = (await client.status(catalogName, request.operationId))?.broadcast;
				if (!response) {
					setIssue({ message: t("notifications.broadcast.error.unknown-outcome"), retry: true });
					return;
				}
			} else if ("problem" in response) {
				setIssue({ message: response.problem });
				return;
			} else if ("accessDenied" in response) {
				showDenied(response.accessDenied);
				return;
			} else if ("publicationChanged" in response) {
				setPublicationWarning({
					request: { ...request, publicationSnapshot: response.publicationSnapshot },
					recipients: response.recipients,
					kind: "republished",
				});
				return;
			} else if ("confirmationRequired" in response) {
				setConfirmation({ recipients: response.recipients, request });
				return;
			}
			unresolved.current = null;
			operation.current = null;
			onSent(response);
		} finally {
			setSending(false);
		}
	};

	const sendOrConfirmRecipients = async (request: SendBroadcastRequest, recipients: number) => {
		if (recipients > CONFIRM_RECIPIENTS && request.confirmedRecipients !== recipients)
			setConfirmation({ recipients, request });
		else await send(request);
	};

	// The preview on screen may still be of the previous selection: a large SSO group takes seconds to expand.
	const submit = async () => {
		if (submitInFlight.current) return;
		setSubmitAttempts((count) => count + 1);
		setIssue(null);
		if (tooLong || Object.keys(requiredErrors).length) return;
		const selection = {
			catalogName,
			groups: idsOf(groups),
			...(userMails.length && { users: userMails }),
			articles: articlePaths,
		};
		const draft = { ...selection, title: title.trim(), body: body.trim() };
		const signature = JSON.stringify(draft);
		if (operation.current?.signature !== signature) operation.current = { signature, id: crypto.randomUUID() };
		const operationId = operation.current.id;
		submitInFlight.current = true;
		setSending(true);
		try {
			if (unresolved.current?.operationId === operationId) {
				await send(unresolved.current);
				return;
			}
			if ((await branch.refresh()).status !== "allowed") return;
			const checked = await client.preview(selection);
			if (!checked) {
				setIssue({ message: t("notifications.broadcast.error.preview-unavailable"), retry: true });
				return;
			}
			if ("problem" in checked) {
				setIssue({ message: checked.problem });
				return;
			}
			updatePreview(checked);
			const deniedGroups = Object.keys(checked.withoutAccess);
			if (deniedGroups.length || checked.usersWithoutAccess?.length) {
				showDenied({ groups: deniedGroups, users: checked.usersWithoutAccess ?? [] });
				return;
			}
			const request = { ...draft, operationId, publicationSnapshot: checked.publicationSnapshot };
			if (checked.changed.length || checked.unpublished.length)
				setPublicationWarning({
					request,
					recipients: checked.recipients,
					kind: checked.unpublished.length ? "unpublished" : "changed",
				});
			else await sendOrConfirmRecipients(request, checked.recipients);
		} finally {
			submitInFlight.current = false;
			setSending(false);
		}
	};

	return {
		issue,
		reset,
		dismissIssue: () => setIssue(null),
		loading: branch.availability.status === "loading" || (enabled && articleOptions === null),
		availability: branch.availability,
		unavailableReason: branch.reason,
		checkAvailability: branch.refresh,
		fields: { users, groups, article, title, body },
		set: { users: setUsers, groups: setGroups, article: setArticle, title: setTitle, body: setBody },
		searchUsers,
		searchGroups,
		loadArticleOptions,
		articlesByPath,
		preview,
		previewLoading,
		errors: {
			...(submitAttempts > 0 && requiredErrors),
			...lengthErrors,
		},
		tooLong,
		publicationWarning: publicationWarning?.kind,
		dismissPublicationWarning: () => setPublicationWarning(null),
		sendPublished: async () => {
			if (!publicationWarning || publicationWarning.kind === "unpublished") return;
			setPublicationWarning(null);
			await sendOrConfirmRecipients(publicationWarning.request, publicationWarning.recipients);
		},
		confirming: confirmation?.recipients ?? null,
		cancelConfirm: () => setConfirmation(null),
		sending,
		submit,
		submitAttempts,
		confirmSend: () =>
			confirmation && send({ ...confirmation.request, confirmedRecipients: confirmation.recipients }),
	};
};
