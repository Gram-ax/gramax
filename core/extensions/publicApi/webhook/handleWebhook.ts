import { env } from "@app/resolveModule/env";
import { getWebhookSourceData, pullCatalog } from "@core/AutoPull/AutoPull";
import { markWebhookPull, withoutPulls } from "@core/AutoPull/PullDebounce";
import type BaseCatalog from "@core/FileStructue/Catalog/BaseCatalog";
import type Logger from "@ext/loggers/Logger";
import { addEvent, Level, traced } from "@ext/loggers/opentelemetry";
import type { Workspace } from "@ext/workspace/Workspace";
import matchesVersionBranch from "./matchesVersionBranch";
import normalizeGitUrl from "./normalizeGitUrl";
import notifyPeers from "./notifyPeers";
import parsePushEvent, { type WebhookProvider } from "./parsePushEvent";
import { verifyGitHubSignature, verifyToken } from "./verifySignature";

export type WebhookDeps = {
	pull?: typeof pullCatalog;
	logger?: Logger;
};

export type WebhookResult = {
	status: number;
	body?: object;
};

export type WebhookRequestInput = {
	headers: { [name: string]: string };
	rawBody: string;
	body: unknown;
};

const getRemoteUrl = async (catalog: BaseCatalog): Promise<string | null> => {
	const storage = catalog.repo?.storage;
	if (!storage) return null;
	try {
		return normalizeGitUrl(String(await (storage as { getUrl(): Promise<string> }).getUrl())) || null;
	} catch {
		return null;
	}
};

const matchesBranches = async (catalog: BaseCatalog, branches: Set<string>): Promise<boolean> => {
	const current = await catalog.repo.gvc.getCurrentBranchName().catch(() => null);
	if (current && branches.has(current)) return true;
	const versions = catalog.props?.versions;
	if (!catalog.repo.isBare || !versions?.length) return false;
	for (const branch of branches) {
		if (matchesVersionBranch(branch, versions)) return true;
	}
	return false;
};

type PendingPushes = Map<string, Set<string>>;
type QueuedPull = { pending: PendingPushes; pull: (pending: PendingPushes) => Promise<void> };
const queuedPulls = new WeakMap<Workspace, Map<string, QueuedPull>>();

const pullIfStillMatched = async (
	workspace: Workspace,
	catalogName: string,
	pending: PendingPushes,
	deps: WebhookDeps,
	secret: string,
): Promise<void> => {
	try {
		const catalog = workspace.getAllCatalogs().get(catalogName);
		if (!catalog) return;
		const url = await getRemoteUrl(catalog);
		const branches = url && pending.get(url);
		if (!branches || !(await matchesBranches(catalog, branches))) return;

		const pull = deps.pull ?? pullCatalog;
		const outcome = await traced("webhook-pull", { level: Level.Commands, args: [catalogName] }, () =>
			pull(catalog, deps.logger, getWebhookSourceData),
		);
		if (outcome === "pulled" || outcome === "up-to-date") markWebhookPull(catalogName);
		if (outcome === "pulled") await notifyPeers(catalogName, secret, "pull", deps.logger);
	} catch (error) {
		addEvent("webhook-pull", Level.Commands, {
			catalog: catalogName,
			status: "error",
			message: String(error),
		});
		deps.logger?.logWarning(`Webhook pull failed for "${catalogName}": ${error}`);
	}
};

const drainPulls = async (catalogName: string, queues: Map<string, QueuedPull>, queue: QueuedPull): Promise<void> => {
	try {
		while (queue.pending.size) {
			await withoutPulls(catalogName, async () => {
				// The pull fetches every ref. Keep all candidates until the lock is acquired so a
				// later push whose branch stopped matching cannot discard earlier matching pushes.
				const pending = queue.pending;
				queue.pending = new Map();
				await queue.pull(pending);
			});
		}
	} finally {
		queues.delete(catalogName);
	}
};

const queuePull = (
	workspace: Workspace,
	catalogName: string,
	url: string,
	branch: string,
	deps: WebhookDeps,
	secret: string,
) => {
	let queues = queuedPulls.get(workspace);
	if (!queues) {
		queues = new Map();
		queuedPulls.set(workspace, queues);
	}
	const queue = queues.get(catalogName);
	if (queue) {
		const branches = queue.pending.get(url);
		if (branches) branches.add(branch);
		else queue.pending.set(url, new Set([branch]));
		return;
	}

	const newQueue: QueuedPull = {
		pending: new Map([[url, new Set([branch])]]),
		pull: (pending) => pullIfStillMatched(workspace, catalogName, pending, deps, secret),
	};
	queues.set(catalogName, newQueue);
	void drainPulls(catalogName, queues, newQueue);
};

export const handleWebhookPush = async (
	input: WebhookRequestInput,
	workspace: Workspace,
	deps: WebhookDeps = {},
): Promise<WebhookResult> => {
	const secret = env("WEBHOOK_SECRET");
	if (!secret) return { status: 404 };

	const { headers, rawBody, body } = input;
	let provider: WebhookProvider;
	// Verify the signature/token before branching on the event type — otherwise non-push events leak
	// whether the webhook is configured (200 vs 404) to unauthenticated callers. Ping/non-push events
	// from GitHub/GitLab are signed too.
	if (headers["x-github-event"]) {
		if (!verifyGitHubSignature(rawBody, headers["x-hub-signature-256"], secret)) return { status: 401 };
		if (headers["x-github-event"] !== "push")
			return { status: 200, body: { status: "ignored", reason: "not a push event" } };
		provider = "github";
	} else if (headers["x-gitlab-event"]) {
		if (!verifyToken(headers["x-gitlab-token"], secret)) return { status: 401 };
		if (headers["x-gitlab-event"] !== "Push Hook")
			return { status: 200, body: { status: "ignored", reason: "not a push event" } };
		provider = "gitlab";
	} else {
		return { status: 400 };
	}

	const event = parsePushEvent(provider, body);
	if (!event) return { status: 400 };
	if (!event.branch) return { status: 200, body: { status: "ignored", reason: "not a branch push" } };

	const { branch } = event;
	const targets = new Set(event.repoUrls.map(normalizeGitUrl).filter(Boolean));
	const branches = new Set([branch]);
	let hasMatchingRemote = false;
	const matches: { name: string; url: string }[] = [];
	for (const catalog of workspace.getAllCatalogs().values()) {
		const url = await getRemoteUrl(catalog);
		if (!url || !targets.has(url)) continue;
		hasMatchingRemote = true;
		if (await matchesBranches(catalog, branches)) matches.push({ name: catalog.name, url });
	}

	if (!matches.length) {
		const reason = hasMatchingRemote ? "ref does not match catalog branch" : "no catalog matches repository";
		return { status: 200, body: { status: "ignored", reason } };
	}

	for (const { name, url } of matches) queuePull(workspace, name, url, branch, deps, secret);
	const catalogNames = matches.map(({ name }) => name);

	return {
		status: 200,
		body: {
			status: "accepted",
			catalog: catalogNames[0],
			...(catalogNames.length > 1 ? { catalogs: catalogNames } : {}),
		},
	};
};

export const handleWebhookRefresh = async (
	headers: { [name: string]: string },
	workspace: Workspace,
	catalogName: string,
): Promise<WebhookResult> => {
	const secret = env("WEBHOOK_SECRET");
	if (!secret) return { status: 404 };
	if (!verifyToken(headers["x-webhook-token"], secret)) return { status: 401 };

	// Re-read the catalog list from disk and reconcile in-memory state with it: a peer may have just cloned
	// (add), pulled/checked-out/reset (refresh), or removed (drop from memory) the catalog on the shared volume.
	const result = await workspace.reconcileCatalogFromDisk(catalogName);
	if (result === "not-found") return { status: 404 };
	return { status: 200, body: { status: result, catalog: catalogName } };
};
