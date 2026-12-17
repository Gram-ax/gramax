/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */
import FetchService from "@core-ui/ApiServices/FetchService";
import type { ScheduleDto } from "@ext/enterprise/EnterpriseApi";
import { timeFromUtc } from "@ext/git/core/GitMergeRequest/logic/mergeRequestTime";
import { mergeRequestStore } from "@ext/git/core/GitMergeRequest/logic/store/MergeRequestStore";
import type { MergeRequest } from "@ext/git/core/GitMergeRequest/model/MergeRequest";
import { toast } from "@ui-kit/Toast";
import { cancelSchedule, cancelScheduleFirst, isScheduleOf, refreshSchedule } from "./scheduleActions";
import type { ScheduleClient } from "./scheduleClient";

jest.mock("@core-ui/ApiServices/FetchService", () => ({ __esModule: true, default: { fetch: jest.fn() } }));
// The real getter is `useContext`: the actions run after rendering and must never touch it.
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	__esModule: true,
	default: {
		get value() {
			throw new Error("Invalid hook call: context read outside rendering");
		},
	},
}));
jest.mock("@core-ui/ContextServices/SourceDataService", () => ({
	__esModule: true,
	default: {
		get value() {
			throw new Error("Invalid hook call: context read outside rendering");
		},
	},
}));
jest.mock("@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService", () => ({
	__esModule: true,
	default: { updateBranch: jest.fn() },
}));
jest.mock("@components/Article/ArticleUpdater/ArticleUpdaterService", () => ({
	__esModule: true,
	default: { update: jest.fn() },
}));
jest.mock("@ext/localization/locale/translate", () => ({ __esModule: true, default: (key: string) => key }));
jest.mock("@ui-kit/Toast", () => ({ toast: jest.fn() }));

const api = { getSchedule: jest.fn(), cancelSchedule: jest.fn() };
const CLIENT = { api, token: "t", gesUrl: "g", resourceId: "bank/cards" } as unknown as ScheduleClient;
let client: ScheduleClient | null = CLIENT;
const urls = {
	getVersionControlStatuses: () => "statuses",
	getVersionControlCheckoutBranchUrl: (branch: string) => `checkout:${branch}`,
	getVersionControlDeleteBranchUrl: (branch: string) => `delete:${branch}`,
	findConflictingBranches: () => "conflicts",
} as never;

const SERVER_CREATED_AT = "2025-08-28 12:16:52";
/** What the client reads from that `open.yaml` time: shifted by today's offset of the machine, not the date's. */
const CLIENT_CREATED_AT = timeFromUtc(SERVER_CREATED_AT)?.toISOString() ?? "";

const mergeRequest = (patch: Partial<MergeRequest> = {}) =>
	({
		sourceBranchRef: "tarify-2027",
		targetBranchRef: "master",
		creator: { name: "М", email: "m.ivanova@bank.ru" },
		createdAt: CLIENT_CREATED_AT,
		options: { deleteAfterMerge: true, squash: false },
		...patch,
	}) as unknown as MergeRequest;

const schedule = (patch: Partial<ScheduleDto> = {}): ScheduleDto => ({
	targetBranch: "master",
	mrCreatedAt: SERVER_CREATED_AT,
	mrCreator: "m.ivanova@bank.ru",
	runAt: "2026-12-20T06:00:00.000Z",
	message: null,
	status: "scheduled",
	result: null,
	sourceSha: "head",
	...patch,
});

const PLAN = { sourceBranch: "vklady-2027", runAt: "2026-12-20T05:00:00.000Z", author: "p.petrov@bank.ru" };

/** What `schedule/get` answers: the branch's schedule, the protected main branch, the zone, other plans. */
const view = (own: ScheduleDto | null, patch: object = {}) => ({
	schedule: own,
	mainBranch: "master",
	timeZone: "Europe/Moscow",
	plans: [],
	...patch,
});

const BRANCH = { name: "tarify-2027", lastCommitOid: "head" } as never;
const answer = (body: unknown, ok = true) => ({ ok, json: async () => body, text: async () => body });
const fetchMock = FetchService.fetch as jest.Mock;
const respond = (map: Record<string, unknown>) =>
	fetchMock.mockImplementation(async (url: string) => answer(map[url] ?? "", url in map));
/** The closing steps; the conflict check runs before them on every load. */
const urlsCalled = () => fetchMock.mock.calls.map(([url]) => url).filter((url) => url !== "conflicts");

/** Loads with the request already in the store, as the panel state does. */
const refresh = (request: MergeRequest, navigate = jest.fn(), branch = BRANCH) => {
	mergeRequestStore.setState({ mergeRequest: request });
	return refreshSchedule(urls, client, "M.Ivanova@bank.ru", request, branch, navigate);
};

beforeEach(() => {
	jest.clearAllMocks();
	client = CLIENT;
	fetchMock.mockImplementation(async () => answer([]));
	mergeRequestStore.getState().reset();
});

describe("isScheduleOf", () => {
	it("matches the request whose open.yaml time the server read as text", () => {
		expect(isScheduleOf(schedule(), mergeRequest())).toBe(true);
	});

	it("matches a client copy that is a Date, as the request model sometimes holds it", () => {
		expect(isScheduleOf(schedule(), mergeRequest({ createdAt: new Date(CLIENT_CREATED_AT) } as never))).toBe(true);
	});

	it("does not match a server time it cannot read", () => {
		expect(isScheduleOf(schedule({ mrCreatedAt: "never" }), mergeRequest())).toBe(false);
	});

	it.each([
		["another second", { createdAt: "2025-08-28T12:16:53.000Z" }],
		["another day", { createdAt: "2025-08-30T12:16:52.000Z" }],
		["another author", { creator: { name: "П", email: "petrov@bank.ru" } }],
		["another target", { targetBranchRef: "release" }],
	])("does not match %s", (_, patch) => {
		expect(isScheduleOf(schedule(), mergeRequest(patch as never))).toBe(false);
	});
});

describe("refreshSchedule", () => {
	it("keeps scheduling off without the server or an answer from it", async () => {
		client = null;
		await refresh(mergeRequest());
		expect(mergeRequestStore.getState().mainBranch).toBeNull();

		client = CLIENT;
		api.getSchedule.mockResolvedValue(null);
		await refresh(mergeRequest());
		expect(mergeRequestStore.getState().mainBranch).toBeNull();
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("keeps only the schedule of this request", async () => {
		api.getSchedule.mockResolvedValue(view(schedule()));
		await refresh(mergeRequest());
		expect(api.getSchedule).toHaveBeenCalledWith("t", "bank/cards", "tarify-2027", "head");
		expect(mergeRequestStore.getState()).toEqual(
			expect.objectContaining({ mainBranch: "master", serverTimeZone: "Europe/Moscow", schedule: schedule() }),
		);

		api.getSchedule.mockResolvedValue(view(schedule({ mrCreatedAt: "2026-11-01 00:00:00" })));
		await refresh(mergeRequest());
		expect(mergeRequestStore.getState().schedule).toBeNull();
	});

	it("merges the branch in memory with the main branch and every plan into it, keeping the conflicting files", async () => {
		api.getSchedule.mockResolvedValue(view(null, { plans: [PLAN] }));
		respond({ conflicts: { "vklady-2027": ["tarify.md"] } });
		await refresh(mergeRequest());
		expect(fetchMock).toHaveBeenCalledWith(
			"conflicts",
			JSON.stringify(["master", "vklady-2027"]),
			"application/json",
		);
		expect(mergeRequestStore.getState()).toEqual(
			expect.objectContaining({ mainConflicts: [], planConflict: { plan: PLAN, paths: ["tarify.md"] } }),
		);

		respond({ conflicts: { master: ["a.md", "b.md"] } });
		await refresh(mergeRequest());
		expect(mergeRequestStore.getState()).toEqual(
			expect.objectContaining({ mainConflicts: ["a.md", "b.md"], planConflict: null }),
		);
	});

	it("merges nothing in memory while the panel is closed", async () => {
		api.getSchedule.mockResolvedValue(view(null, { plans: [PLAN] }));
		const request = mergeRequest();
		mergeRequestStore.setState({ mergeRequest: request });
		await refreshSchedule(urls, client, "M.Ivanova@bank.ru", request, BRANCH, jest.fn(), false);
		expect(fetchMock).not.toHaveBeenCalledWith("conflicts", expect.anything(), expect.anything());
		expect(mergeRequestStore.getState().mainBranch).toBe("master");
	});

	it("checks nothing for a request into another branch than the main one", async () => {
		api.getSchedule.mockResolvedValue(view(null, { plans: [PLAN] }));
		await refresh(mergeRequest({ targetBranchRef: "release" }));
		expect(fetchMock).not.toHaveBeenCalled();
		expect(mergeRequestStore.getState().planConflict).toBeNull();
	});

	it("drops an answer for a request that is no longer shown", async () => {
		let resolve: (value: unknown) => void;
		api.getSchedule.mockReturnValue(new Promise((r) => (resolve = r)));
		const loading = refresh(mergeRequest());
		mergeRequestStore.setState({ mergeRequest: mergeRequest({ sourceBranchRef: "other" } as never) });
		resolve(view(schedule()));
		await loading;
		expect(mergeRequestStore.getState().schedule).toBeNull();
	});

	it("leaves for the target branch and deletes the request's branch after a server merge", async () => {
		api.getSchedule.mockResolvedValue(view(schedule({ status: "done", headPublished: true })));
		respond({ statuses: [], "checkout:master": "/catalog/master", "delete:tarify-2027": "" });
		const navigate = jest.fn();
		await refresh(mergeRequest(), navigate);
		expect(urlsCalled()).toEqual(["statuses", "checkout:master", "delete:tarify-2027"]);
		expect(navigate).toHaveBeenCalledWith("/catalog/master");
		expect(mergeRequestStore.getState().publishedWithLocalChanges).toBe(false);
	});

	it("keeps the branch the request does not delete, and only leaves it", async () => {
		api.getSchedule.mockResolvedValue(view(schedule({ status: "done" })));
		respond({ statuses: [], "checkout:master": "/catalog/master" });
		await refresh(mergeRequest({ options: { deleteAfterMerge: false, squash: false } } as never));
		expect(urlsCalled()).toEqual(["statuses", "checkout:master"]);
	});

	it.each([
		["local changes", [{ path: "a.md" }], true],
		["commits the server never saw", [], false],
		["a head the server could not judge", [], null],
	])("keeps the branch with %s and says so", async (_, statuses, headPublished) => {
		api.getSchedule.mockResolvedValue(view(schedule({ status: "done", headPublished })));
		respond({ statuses });
		await refresh(mergeRequest());
		expect(mergeRequestStore.getState().publishedWithLocalChanges).toBe(true);
		expect(urlsCalled()).not.toContain("checkout:master");
	});

	it("neither closes nor speaks of local changes when the statuses cannot be read", async () => {
		api.getSchedule.mockResolvedValue(view(schedule({ status: "done", headPublished: true })));
		fetchMock.mockImplementation(async (url: string) => answer([], url !== "statuses"));
		await refresh(mergeRequest());
		expect(mergeRequestStore.getState().publishedWithLocalChanges).toBe(false);
		expect(urlsCalled()).not.toContain("checkout:master");
	});

	it("stops closing once another request is on screen", async () => {
		api.getSchedule.mockResolvedValue(view(schedule({ status: "done", headPublished: true })));
		fetchMock.mockImplementation(async (url: string) => {
			if (url === "statuses")
				mergeRequestStore.setState({ mergeRequest: mergeRequest({ sourceBranchRef: "other" } as never) });
			return answer(url === "statuses" ? [] : "/catalog/master");
		});
		const navigate = jest.fn();
		await refresh(mergeRequest(), navigate);
		expect(urlsCalled()).toEqual(["statuses"]);
		expect(navigate).not.toHaveBeenCalled();
	});

	it("does nothing for a schedule not done or someone else's request", async () => {
		api.getSchedule.mockResolvedValue(view(schedule({ status: "failed" })));
		await refresh(mergeRequest());
		api.getSchedule.mockResolvedValue(view(schedule({ status: "done", mrCreator: "petrov@bank.ru" })));
		await refresh(mergeRequest({ creator: { name: "П", email: "petrov@bank.ru" } } as never));
		expect(urlsCalled()).toEqual([]);
	});
});

describe("refreshSchedule superseded by a newer refresh", () => {
	it("resolves only once the newer refresh has written its result", async () => {
		const request = mergeRequest();
		let answerFirst: (value: unknown) => void;
		let answerSecond: (value: unknown) => void;
		api.getSchedule
			.mockReturnValueOnce(new Promise((resolve) => (answerFirst = resolve)))
			.mockReturnValueOnce(new Promise((resolve) => (answerSecond = resolve)));
		let firstDone = false;
		const first = refresh(request).then(() => (firstDone = true));
		const second = refresh(request);

		answerFirst(view(null));
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(firstDone).toBe(false);

		answerSecond(view(schedule()));
		await Promise.all([first, second]);
		expect(mergeRequestStore.getState().schedule).toEqual(schedule());
	});
});

describe("cancelScheduleFirst", () => {
	const cancel = (request = mergeRequest()) => cancelScheduleFirst(client, request);
	beforeEach(() => mergeRequestStore.setState({ mainBranch: "master", schedule: null }));

	it("goes on without asking where Gramax has no schedule server", async () => {
		client = null;
		expect(await cancel()).toBe(true);
		expect(api.cancelSchedule).not.toHaveBeenCalled();
	});

	it.each([
		["the server did not answer or the catalog is not on it", null, "master"],
		["the request goes into another branch than the protected main one", "master", "release"],
	])("goes on without asking where %s: no plan can exist", async (_, mainBranch, targetBranchRef) => {
		mergeRequestStore.setState({ mainBranch });
		expect(await cancel(mergeRequest({ targetBranchRef }))).toBe(true);
		expect(api.cancelSchedule).not.toHaveBeenCalled();
	});

	it.each(["no-route", "forbidden"])("goes on when the cancel answers %s: nothing to cancel there", async (error) => {
		api.cancelSchedule.mockResolvedValue({ error });
		expect(await cancel()).toBe(true);
		expect(toast).not.toHaveBeenCalled();
	});

	it("asks the server even when the client knows of no schedule", async () => {
		api.cancelSchedule.mockResolvedValue({});
		expect(await cancel()).toBe(true);
		expect(api.cancelSchedule).toHaveBeenCalledWith("t", { resourceId: "bank/cards", sourceBranch: "tarify-2027" });
	});

	it.each([
		["unavailable", "git.merge-requests.schedule.cancel-failed"],
		["running", "git.merge-requests.schedule.errors.running"],
		["not-author", "git.merge-requests.schedule.cancel-not-author"],
	])("stops the action when the cancel answers %s", async (error, text) => {
		mergeRequestStore.setState({ schedule: schedule() });
		api.cancelSchedule.mockResolvedValue({ error });
		expect(await cancel()).toBe(false);
		expect(toast).toHaveBeenCalledWith(text, { status: "error" });
		expect(mergeRequestStore.getState().schedule).toEqual(schedule());
	});
});

describe("cancelSchedule", () => {
	it.each([
		["forbidden", "git.merge-requests.schedule.errors.forbidden"],
		["no-route", "git.merge-requests.schedule.cancel-failed"],
	])("keeps the plan and says why when «Отменить» is answered %s", async (error, text) => {
		mergeRequestStore.setState({ schedule: schedule() });
		api.cancelSchedule.mockResolvedValue({ error });
		expect(await cancelSchedule(CLIENT, mergeRequest())).toBe(false);
		expect(toast).toHaveBeenCalledWith(text, { status: "error" });
		expect(mergeRequestStore.getState().schedule).toEqual(schedule());
	});
});
