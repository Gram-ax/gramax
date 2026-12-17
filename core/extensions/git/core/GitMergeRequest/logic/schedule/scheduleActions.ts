import type { ClientGitStatus } from "@app/commands/versionControl/statuses";
import ArticleUpdaterService from "@components/Article/ArticleUpdater/ArticleUpdaterService";
import isSameEmail from "@core/utils/isSameEmail";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import type { ScheduleDto, ScheduleView } from "@ext/enterprise/EnterpriseApi";
import BranchUpdaterService from "@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService";
import type GitBranchData from "@ext/git/core/GitBranch/model/GitBranchData";
import { timeFromUtc } from "@ext/git/core/GitMergeRequest/logic/mergeRequestTime";
import { mergeRequestStore, type ScheduleContext } from "@ext/git/core/GitMergeRequest/logic/store/MergeRequestStore";
import type { MergeRequest } from "@ext/git/core/GitMergeRequest/model/MergeRequest";
import t from "@ext/localization/locale/translate";
import { toast } from "@ui-kit/Toast";
import type { ScheduleClient } from "./scheduleClient";

export const isWaiting = (schedule: ScheduleDto | null): boolean =>
	schedule?.status === "scheduled" || schedule?.status === "running";

/**
 * The same moment of creation. The client's `createdAt` is the raw `open.yaml` time passed through `timeFromUtc`;
 * the server keeps the raw time. Passing it through the same function makes the two exactly comparable.
 */
const sameCreation = (client: string | Date, server: string): boolean => {
	const expected = timeFromUtc(server)?.getTime();
	return expected !== undefined && !Number.isNaN(expected) && new Date(client).getTime() === expected;
};

/** The schedule was set for this very request: created at the same moment, by the same author, into the same branch. */
export const isScheduleOf = (schedule: ScheduleDto, mergeRequest: MergeRequest): boolean =>
	sameCreation(mergeRequest.createdAt, schedule.mrCreatedAt) &&
	isSameEmail(mergeRequest.creator.email, schedule.mrCreator) &&
	mergeRequest.targetBranchRef === schedule.targetBranch;

const closing = new Set<string>();

/**
 * After the server merged the request, the author's Gramax does what a manual merge does: leaves for the target
 * branch and, when the request deletes its branch, deletes it here too, but only if the server says the local head
 * is published. Local changes or commits the server never got keep the branch, with a message. `stale` is asked
 * before every step that changes something: another catalog or request on screen stops the closing.
 */
const closeAfterServerMerge = async (
	apiUrlCreator: ApiUrlCreator,
	mergeRequest: MergeRequest,
	schedule: ScheduleDto,
	stale: () => boolean,
	navigate: (path: string) => Promise<void> | void,
): Promise<boolean> => {
	const source = mergeRequest.sourceBranchRef;
	if (closing.has(source)) return false;
	closing.add(source);
	try {
		const statuses = await FetchService.fetch<ClientGitStatus[]>(apiUrlCreator.getVersionControlStatuses(false));
		// Unknown statuses close nothing and claim nothing: the next refresh asks again.
		if (!statuses.ok) return false;
		if ((await statuses.json()).length > 0) return true;
		const deleteBranch = mergeRequest.options?.deleteAfterMerge === true;
		if (deleteBranch && schedule.headPublished !== true) return true;
		if (stale()) return false;

		const checkout = await FetchService.fetch(
			apiUrlCreator.getVersionControlCheckoutBranchUrl(mergeRequest.targetBranchRef, false),
		);
		if (!checkout.ok) return false;
		const path = await checkout.text();
		if (deleteBranch) await FetchService.fetch(apiUrlCreator.getVersionControlDeleteBranchUrl(source));
		if (stale()) return false;
		await navigate(path);
		await BranchUpdaterService.updateBranch(apiUrlCreator);
		await ArticleUpdaterService.update(apiUrlCreator);
		return false;
	} finally {
		closing.delete(source);
	}
};

/**
 * Plans go only into the protected main branch. Before scheduling or merging, the request's branch is merged in
 * memory with the main branch and with every other plan into it: a conflict found now cannot surprise anyone at the
 * set time.
 */
const scheduleContext = async (
	apiUrlCreator: ApiUrlCreator,
	view: ScheduleView,
	mergeRequest: MergeRequest,
	checkConflicts: boolean,
): Promise<ScheduleContext> => {
	const { mainBranch, timeZone, plans } = view;
	const context = { mainBranch, serverTimeZone: timeZone, mainConflicts: [], planConflict: null };
	if (!checkConflicts || !mainBranch || mainBranch !== mergeRequest.targetBranchRef) return context;
	const res = await FetchService.fetch<Record<string, string[]>>(
		apiUrlCreator.findConflictingBranches(),
		JSON.stringify([mainBranch, ...plans.map((plan) => plan.sourceBranch)]),
		MimeTypes.json,
	);
	if (!res.ok) return context;
	const conflicting = await res.json();
	const plan = plans.find((plan) => conflicting[plan.sourceBranch]);
	return {
		...context,
		mainConflicts: conflicting[mainBranch] ?? [],
		planConflict: plan ? { plan, paths: conflicting[plan.sourceBranch] } : null,
	};
};

let generation = 0;
let latest: Promise<void> = Promise.resolve();

/**
 * Loads the schedule of the request's branch; a server merge of the author's own request closes it locally.
 * `client` and `userMail` are read from context while rendering: this runs later, outside it. The merges in memory
 * against the plans run only for an open panel (`checkConflicts`): nobody sees their result otherwise, and every
 * branch update would pay for them.
 */
export const refreshSchedule = async (...args: Parameters<typeof loadSchedule>): Promise<void> => {
	latest = loadSchedule(...args);
	// A newer refresh makes this one stop early: whoever awaits it waits for the store the newest one writes.
	for (let run = latest; ; run = latest) {
		await run;
		if (run === latest) return;
	}
};

const loadSchedule = async (
	apiUrlCreator: ApiUrlCreator,
	client: ScheduleClient | null,
	userMail: string | undefined,
	mergeRequest: MergeRequest | null,
	branch: GitBranchData | null,
	navigate: (path: string) => Promise<void> | void,
	checkConflicts = true,
): Promise<void> => {
	const current = ++generation;
	const store = mergeRequestStore.getState();
	const stale = () => current !== generation || mergeRequestStore.getState().mergeRequest !== mergeRequest;
	if (!client || !mergeRequest) return store.reset();

	// No answer: the panel works as before, without scheduling.
	const view = await client.api.getSchedule(
		client.token,
		client.resourceId,
		mergeRequest.sourceBranchRef,
		branch?.lastCommitOid || undefined,
	);
	if (stale()) return;
	if (!view) return store.reset();
	const context = await scheduleContext(apiUrlCreator, view, mergeRequest, checkConflicts);
	if (stale()) return;
	const own = view.schedule && isScheduleOf(view.schedule, mergeRequest) ? view.schedule : null;
	store.setSchedule(own, context);

	const author = isSameEmail(mergeRequest.creator.email, userMail);
	const keptLocally =
		own?.status === "done" &&
		author &&
		(await closeAfterServerMerge(apiUrlCreator, mergeRequest, own, stale, navigate));
	if (!stale()) store.setPublishedWithLocalChanges(!!keptLocally);
};

/**
 * Reads the plans again right before scheduling or merging: another branch may have been scheduled since the panel
 * opened, or the server may have published this very request meanwhile. `false` stops the action; the panel shows
 * why, the conflict above the buttons or the published request.
 */
export const refreshBeforeAction = async (
	mergeRequest: MergeRequest,
	action: "schedule" | "merge",
): Promise<boolean> => {
	await mergeRequestStore.getState().refresh();
	const { planConflict, mainConflicts, schedule, mergeRequest: shown } = mergeRequestStore.getState();
	if (shown?.sourceBranchRef !== mergeRequest.sourceBranchRef || schedule?.status === "done") return false;
	return !planConflict && !(action === "schedule" && mainConflicts.length > 0);
};

/**
 * A manual merge or a deletion of the request goes only after the server confirms nothing will be published on
 * schedule. A plan exists only for a request into the protected main branch the server named in its last answer:
 * without that answer (no server, no route, the catalog not on the server) there is nothing to cancel, and the action
 * goes on. The client's copy of the schedule itself does not prove there is none, so the server is asked then.
 * `false` stops the action, the user has been told why.
 */
export const cancelScheduleFirst = async (
	client: ScheduleClient | null,
	mergeRequest: MergeRequest,
): Promise<boolean> => {
	const { mainBranch } = mergeRequestStore.getState();
	if (!client || !mainBranch || mainBranch !== mergeRequest.targetBranchRef) return true;
	return cancelSchedule(client, mergeRequest, ["no-route", "forbidden"]);
};

/**
 * Cancels the plan of the request on the server. `nothingThere` are answers that leave no plan to worry about;
 * any other refusal keeps the plan and is told to the user, and the result is `false`.
 */
export const cancelSchedule = async (
	client: ScheduleClient,
	mergeRequest: MergeRequest,
	nothingThere: readonly string[] = [],
): Promise<boolean> => {
	const result = await client.api.cancelSchedule(client.token, {
		resourceId: client.resourceId,
		sourceBranch: mergeRequest.sourceBranchRef,
	});
	if (result.error && nothingThere.includes(result.error)) return true;
	if (result.error) {
		toast(scheduleErrorText(result.error, "cancel", mergeRequest.targetBranchRef), { status: "error" });
		return false;
	}
	mergeRequestStore.getState().setSchedule(null);
	return true;
};

/**
 * The words for a refusal of `set` or `cancel`. `unavailable` is no answer at all; a code the client does not know
 * came from a server that answered, so it is the server's failure, not the network's.
 */
export const scheduleErrorText = (error: string, action: "set" | "cancel", targetBranch: string): string => {
	switch (error) {
		case "not-author":
			return action === "set"
				? t("git.merge-requests.schedule.errors.not-author")
				: t("git.merge-requests.schedule.cancel-not-author");
		case "forbidden":
			return t("git.merge-requests.schedule.errors.forbidden");
		case "mr-not-found":
			return t("git.merge-requests.schedule.errors.mr-not-found");
		case "mr-legacy":
			return t("git.merge-requests.schedule.errors.mr-legacy");
		case "cannot-merge":
			return t("git.merge-requests.schedule.errors.cannot-merge", { target: targetBranch });
		case "not-main-branch":
			return t("git.merge-requests.schedule.errors.not-main-branch");
		case "running":
			return t("git.merge-requests.schedule.errors.running");
		case "invalid-time":
			return t("git.merge-requests.schedule.errors.past-time");
		case "invalid-message":
			return t("git.merge-requests.schedule.errors.invalid-message");
		case "gitlab-unavailable":
			return t("git.merge-requests.schedule.errors.gitlab-unavailable");
		// A server without the schedule routes cannot schedule here at all, as one that does not answer.
		case "no-route":
		case "unavailable":
			return action === "set"
				? t("git.merge-requests.schedule.errors.unavailable")
				: t("git.merge-requests.schedule.cancel-failed");
		default:
			return t("git.merge-requests.schedule.errors.internal");
	}
};
