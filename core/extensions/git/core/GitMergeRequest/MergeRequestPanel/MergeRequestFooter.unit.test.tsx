/** biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers */

import { cancelSchedule } from "@ext/git/core/GitMergeRequest/logic/schedule/scheduleActions";
import { useScheduleClient } from "@ext/git/core/GitMergeRequest/logic/schedule/scheduleClient";
import { mergeRequestStore } from "@ext/git/core/GitMergeRequest/logic/store/MergeRequestStore";
import type { MergeRequest } from "@ext/git/core/GitMergeRequest/model/MergeRequest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { MergeRequestFooter } from "./MergeRequestFooter";

jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	__esModule: true,
	default: { value: { user: { info: { mail: "m.ivanova@bank.ru" } } } },
}));
jest.mock("@ext/localization/locale/translate", () => ({
	__esModule: true,
	default: (key: string, values?: Record<string, string>) => (values ? `${key} ${JSON.stringify(values)}` : key),
}));
jest.mock("@ext/localization/locale/translateTemplate", () => {
	const template = (key: string, values: Record<string, unknown>) => (
		<>
			{key}
			{Object.entries(values).map(([name, value]) => (
				<span key={name}>
					{` ${name}:`}
					{value as never}
				</span>
			))}
		</>
	);
	return { __esModule: true, translateTemplate: template, tCode: template };
});
jest.mock("@ext/git/core/GitMergeRequest/components/MergeButton", () => ({
	__esModule: true,
	default: () => <button type="button">merge</button>,
}));
jest.mock("./MergeRequestApprovers", () => ({ MergeRequestApprovers: () => null }));
jest.mock("@ui-kit/Toast", () => ({ toast: jest.fn() }));
jest.mock("@ui-kit/Textarea", () => ({ AutogrowTextarea: (props: object) => <textarea {...props} /> }));
jest.mock("@ui-kit/Calendar", () => ({ Calendar: () => null }));
jest.mock("@ext/git/core/GitMergeRequest/logic/schedule/scheduleClient", () => ({
	useScheduleClient: jest.fn(),
}));
jest.mock("@ext/git/core/GitMergeRequest/logic/schedule/scheduleActions", () => ({
	...jest.requireActual("@ext/git/core/GitMergeRequest/logic/schedule/scheduleActions"),
	cancelSchedule: jest.fn(async () => true),
}));

const mergeRequest = {
	sourceBranchRef: "tarify-2027",
	targetBranchRef: "master",
	creator: { name: "М", email: "m.ivanova@bank.ru" },
	approvers: [],
	createdAt: "2026-10-20T09:15:00.000Z",
} as unknown as MergeRequest;

/** The moment 2026-10-24 05:00 UTC, as the test process shows it on its own clock and in its locale. */
const PLAN_AT = new Intl.DateTimeFormat(undefined, {
	year: "numeric",
	month: "numeric",
	day: "numeric",
	hour: "numeric",
	minute: "2-digit",
}).format(new Date("2026-10-24T05:00:00.000Z"));

const setSchedule = jest.fn();
const api = { setSchedule };
const CLIENT = { api, token: "t", resourceId: "bank/cards" };

const footer = (status: "approved" | "draft" = "approved", request = mergeRequest) =>
	render(
		<TooltipProvider>
			<MergeRequestFooter mergeRequest={request} pathnames={[]} status={status} />
		</TooltipProvider>,
	);
const scheduling = () => screen.queryByRole("checkbox", { name: "git.merge-requests.schedule.title" });

beforeEach(() => {
	jest.useFakeTimers().setSystemTime(new Date(2026, 9, 23, 15, 40));
	jest.clearAllMocks();
	(useScheduleClient as jest.Mock).mockReturnValue(CLIENT);
	mergeRequestStore.setState({
		schedule: null,
		mainBranch: "master",
		serverTimeZone: null,
		mainConflicts: [],
		planConflict: null,
		refresh: async () => {},
		publishedWithLocalChanges: false,
		mergeRequest: mergeRequest as never,
	});
});
afterEach(() => jest.useRealTimers());

describe("MergeRequestFooter scheduling", () => {
	// The panel stays mounted across a checkout: the form of the request left behind was saved as the next one's plan.
	it("closes the open section when the panel moves to another branch's request", () => {
		const { rerender } = footer();
		fireEvent.click(scheduling());
		expect(screen.getByRole("button", { name: "git.merge-requests.schedule.submit" })).toBeTruthy();

		rerender(
			<TooltipProvider>
				<MergeRequestFooter
					mergeRequest={{ ...mergeRequest, sourceBranchRef: "vklady-2027" } as never}
					pathnames={[]}
					status="approved"
				/>
			</TooltipProvider>,
		);

		expect(screen.queryByRole("button", { name: "git.merge-requests.schedule.submit" })).toBeNull();
		expect(screen.getByText("merge")).toBeTruthy();
	});

	it.each([
		["the server does not publish on schedule", null, "master"],
		["the request goes into another branch than the protected main one", "master", "release"],
	])("offers no scheduling where %s", (_, mainBranch, targetBranchRef) => {
		mergeRequestStore.setState({ mainBranch });
		footer("approved", { ...mergeRequest, targetBranchRef } as never);
		expect(scheduling()).toBeNull();
		expect(screen.getByText("merge")).toBeTruthy();
	});

	it.each([
		[
			"the main branch",
			{ mainConflicts: ["tarify.md"] },
			"git.merge-requests.schedule.conflict.main-title main:master",
			"git.merge-requests.schedule.conflict.main main:master",
		],
		[
			"another branch's plan",
			{
				planConflict: {
					plan: {
						sourceBranch: "vklady-2027",
						runAt: "2026-10-24T05:00:00.000Z",
						author: "Петр Петров",
					},
					paths: ["tarify.md"],
				},
			},
			`git.merge-requests.schedule.conflict.plan-titlegit.merge-requests.schedule.conflict.plan-summary branch:vklady-2027 when:${PLAN_AT} author:Петр Петров`,
			"git.merge-requests.schedule.conflict.plan branch:vklady-2027 main:master",
		],
	])(
		"says in words over the buttons what stops the request with %s and what to do, and keeps the submit off",
		(_, conflict, summary, advice) => {
			mergeRequestStore.setState({ serverTimeZone: "Europe/Moscow", ...conflict });
			footer();
			const alert = screen.getByRole("alert");
			expect(alert.textContent).toContain(summary);
			expect(alert.textContent).not.toContain(advice);
			fireEvent.click(screen.getByRole("button", { name: "more" }));
			expect(screen.getByRole("alert").textContent).toContain(advice);
			fireEvent.click(scheduling());
			const submit = screen.getByRole("button", { name: "git.merge-requests.schedule.submit" });
			expect(submit.getAttribute("aria-disabled")).toBe("true");
			fireEvent.click(submit);
			expect(setSchedule).not.toHaveBeenCalled();
		},
	);

	it("warns the author of a plan that it will not go out on time while it conflicts with the main branch", () => {
		mergeRequestStore.setState({
			mainConflicts: ["tarify.md"],
			schedule: { status: "scheduled", runAt: "2026-10-24T06:00:00.000Z" } as never,
		});
		footer();
		fireEvent.click(screen.getByRole("button", { name: "more" }));
		expect(screen.getByRole("alert").textContent).toContain(
			"git.merge-requests.schedule.conflict.main-planned main:master",
		);
	});

	it("shows the scheduling checkbox over the merge button, unchecked", () => {
		footer();
		expect(scheduling().getAttribute("aria-checked")).toBe("false");
		const follows = scheduling().compareDocumentPosition(screen.getByText("merge"));
		expect(follows & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	it("heads the fields it opens: the checkbox comes before the section", () => {
		footer();
		fireEvent.click(scheduling());
		const section = screen.getByRole("region", { name: "git.merge-requests.schedule.title" });
		expect(scheduling().compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	// The reason was shown and the dimmed look applied only on the 16px box: the label looked enabled.
	it("dims a disabled checkbox and ignores a click on its text", () => {
		footer("draft");
		expect((scheduling() as HTMLButtonElement).disabled).toBe(true);
		fireEvent.click(screen.getByText("git.merge-requests.schedule.title"));
		expect(screen.queryByRole("region", { name: "git.merge-requests.schedule.title" })).toBeNull();
	});

	// The plan of a request made a draft later keeps its line: its «Изменить» opened the form and the reason closed it at once.
	it("keeps the form opened from the plan of a draft request, and closes it by the checkbox", async () => {
		mergeRequestStore.setState({ schedule: { status: "scheduled", runAt: "2026-10-24T06:00:00.000Z" } as never });
		footer("draft");
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "git.merge-requests.schedule.edit" }));
		});
		expect(screen.getByRole("region", { name: "git.merge-requests.schedule.title" })).toBeTruthy();
		fireEvent.click(scheduling());
		expect(screen.queryByRole("button", { name: "git.merge-requests.schedule.save" })).toBeNull();
		expect(screen.getByRole("button", { name: "git.merge-requests.schedule.edit" })).toBeTruthy();
	});

	it("closes the open form when the request turns into a draft", () => {
		const { rerender } = footer();
		fireEvent.click(scheduling());
		rerender(
			<TooltipProvider>
				<MergeRequestFooter mergeRequest={mergeRequest} pathnames={[]} status="draft" />
			</TooltipProvider>,
		);
		expect(screen.queryByRole("region", { name: "git.merge-requests.schedule.title" })).toBeNull();
	});

	it("disables scheduling for someone else's request", () => {
		footer("approved", { ...mergeRequest, creator: { name: "П", email: "petrov@bank.ru" } } as never);
		expect((scheduling() as HTMLButtonElement).disabled).toBe(true);
	});

	it("cancels from the scheduled line only after the author confirms, and says so", async () => {
		mergeRequestStore.setState({ schedule: { status: "scheduled", runAt: "2026-10-24T06:00:00.000Z" } as never });
		footer();
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "git.merge-requests.schedule.cancel" }));
		});
		expect(cancelSchedule).not.toHaveBeenCalled();
		expect(document.body.textContent).toContain(
			"git.merge-requests.schedule.cancel-confirm.body branch:tarify-2027",
		);
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "git.merge-requests.schedule.cancel-confirm.confirm" }));
		});
		expect(cancelSchedule).toHaveBeenCalledWith(CLIENT, mergeRequest);
	});

	it.each([
		["cancel", ["git.merge-requests.schedule.cancel", "git.merge-requests.schedule.cancel-confirm.confirm"]],
		["edit", ["git.merge-requests.schedule.edit"]],
	])("reads the schedule again before %s, and does nothing once the server has published it", async (_, buttons) => {
		const refresh = jest.fn(async () => {
			mergeRequestStore.setState({
				schedule: { status: "done", runAt: "2026-10-24T06:00:00.000Z" } as never,
			});
		});
		mergeRequestStore.setState({
			refresh,
			schedule: { status: "scheduled", runAt: "2026-10-24T06:00:00.000Z" } as never,
		});
		footer();
		for (const name of buttons)
			await act(async () => {
				fireEvent.click(screen.getByRole("button", { name }));
			});
		expect(refresh).toHaveBeenCalled();
		expect(cancelSchedule).not.toHaveBeenCalled();
		expect(screen.queryByRole("button", { name: "git.merge-requests.schedule.save" })).toBeNull();
	});

	it("disables scheduling of a draft request", () => {
		footer("draft");
		expect((scheduling() as HTMLButtonElement).disabled).toBe(true);
		fireEvent.click(scheduling());
		expect(screen.queryByRole("region", { name: "git.merge-requests.schedule.title" })).toBeNull();
	});

	it("opens the section with tomorrow at nine and turns merge into schedule", () => {
		footer();
		fireEvent.click(scheduling());
		expect(scheduling().getAttribute("aria-checked")).toBe("true");
		expect(screen.getByRole("region", { name: "git.merge-requests.schedule.title" })).toBeTruthy();
		expect((screen.getByLabelText("git.merge-requests.schedule.date-time") as HTMLInputElement).value).toBe(
			"09:00",
		);
		expect(screen.getByText(/24\.10\.2026|10\/24\/2026/)).toBeTruthy();
		expect(screen.queryByText("merge")).toBeNull();
		expect(screen.getByRole("button", { name: "git.merge-requests.schedule.submit" })).toBeTruthy();
	});

	it("closes the section when scheduling is unchecked", () => {
		footer();
		fireEvent.click(scheduling());
		fireEvent.click(scheduling());
		expect(screen.getByText("merge")).toBeTruthy();
	});

	it("keeps the submit disabled without a time", () => {
		footer();
		fireEvent.click(scheduling());
		fireEvent.change(screen.getByLabelText("git.merge-requests.schedule.date-time"), { target: { value: "" } });
		expect(screen.getByText("git.merge-requests.schedule.errors.empty-time")).toBeTruthy();
		expect(
			(screen.getByRole("button", { name: "git.merge-requests.schedule.submit" }) as HTMLButtonElement).disabled,
		).toBe(true);
	});

	it("keeps the save disabled for a time that has passed", async () => {
		mergeRequestStore.setState({
			schedule: { status: "scheduled", runAt: new Date(2026, 9, 23, 9, 0).toISOString(), message: null } as never,
		});
		footer();
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "git.merge-requests.schedule.edit" }));
		});
		expect(screen.getByText("git.merge-requests.schedule.errors.past-time")).toBeTruthy();
		expect(
			(screen.getByRole("button", { name: "git.merge-requests.schedule.save" }) as HTMLButtonElement).disabled,
		).toBe(true);
	});

	it("reads the plans again before scheduling, and does not schedule into a plan that appeared meanwhile", async () => {
		const refresh = jest.fn(async () => {
			mergeRequestStore.setState({
				planConflict: {
					plan: { sourceBranch: "zolotaya-karta", runAt: "2026-10-24T06:00:00.000Z", author: "p@bank.ru" },
					paths: ["catalog/tarify.md"],
				},
			});
		});
		mergeRequestStore.setState({ refresh });
		footer();
		fireEvent.click(scheduling());
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "git.merge-requests.schedule.submit" }));
		});
		expect(refresh).toHaveBeenCalled();
		expect(setSchedule).not.toHaveBeenCalled();
	});

	it("does not schedule a request the server published meanwhile", async () => {
		mergeRequestStore.setState({
			refresh: async () => mergeRequestStore.setState({ schedule: { status: "done" } as never }),
		});
		footer();
		fireEvent.click(scheduling());
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "git.merge-requests.schedule.submit" }));
		});
		expect(setSchedule).not.toHaveBeenCalled();
	});

	it("sends one schedule for two clicks in a row", async () => {
		let answer: (value: unknown) => void;
		setSchedule.mockReturnValue(new Promise((resolve) => (answer = resolve)));
		footer();
		fireEvent.click(scheduling());
		const submit = screen.getByRole("button", { name: "git.merge-requests.schedule.submit" });
		fireEvent.click(submit);
		fireEvent.click(submit);
		await act(async () => answer({ error: "running" }));
		expect(setSchedule).toHaveBeenCalledTimes(1);
	});

	// The message field loads on the client after the section opens: in a short panel it appeared below the fold.
	it("keeps the open section in sight as its fields appear", () => {
		const resized: (() => void)[] = [];
		const original = globalThis.ResizeObserver;
		globalThis.ResizeObserver = class {
			constructor(callback: () => void) {
				resized.push(callback);
			}
			observe() {}
			disconnect() {}
		} as never;
		try {
			footer();
			fireEvent.click(scheduling());
			const body = document.querySelector<HTMLElement>('[data-qa="merge-request-footer-body"]');
			Object.defineProperty(body, "scrollHeight", { configurable: true, value: 281 });
			for (const callback of resized) callback();
			expect(body.scrollTop).toBe(281);
		} finally {
			globalThis.ResizeObserver = original;
		}
	});

	it("spins the submit while the server saves the plan", async () => {
		let answer: (value: unknown) => void;
		setSchedule.mockReturnValue(new Promise((resolve) => (answer = resolve)));
		footer();
		fireEvent.click(scheduling());
		const idle = screen.getByRole("button", { name: "git.merge-requests.schedule.submit" });
		expect(idle.querySelector(".animate-spin")).toBeNull();

		await act(async () => fireEvent.click(idle));
		const busy = screen.getByRole("button", { name: "git.merge-requests.schedule.submit" });
		expect(busy.querySelector(".animate-spin")).not.toBeNull();

		await act(async () => answer({ error: "running" }));
		expect(
			screen.getByRole("button", { name: "git.merge-requests.schedule.submit" }).querySelector(".animate-spin"),
		).toBeNull();
	});

	it("schedules in UTC with the trimmed message and shows the line", async () => {
		const tomorrowAtNine = new Date(2026, 9, 24, 9, 0).toISOString();
		mergeRequestStore.setState({ serverTimeZone: "Europe/Moscow" });
		setSchedule.mockResolvedValue({
			schedule: { status: "scheduled", runAt: tomorrowAtNine, message: "Тарифы" },
		});
		footer();
		fireEvent.click(scheduling());
		fireEvent.change(screen.getByLabelText(/git.merge-requests.schedule.message/), {
			target: { value: "  Тарифы  " },
		});
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "git.merge-requests.schedule.submit" }));
		});
		expect(setSchedule).toHaveBeenCalledWith("t", {
			resourceId: "bank/cards",
			sourceBranch: "tarify-2027",
			runAt: tomorrowAtNine,
			message: "Тарифы",
		});
		expect(mergeRequestStore.getState().schedule).toEqual(expect.objectContaining({ status: "scheduled" }));
	});

	it.each([
		["not-author", "git.merge-requests.schedule.errors.not-author"],
		["mr-not-found", "git.merge-requests.schedule.errors.mr-not-found"],
		["mr-legacy", "git.merge-requests.schedule.errors.mr-legacy"],
		["cannot-merge", 'git.merge-requests.schedule.errors.cannot-merge {"target":"master"}'],
		["not-main-branch", "git.merge-requests.schedule.errors.not-main-branch"],
		["running", "git.merge-requests.schedule.errors.running"],
		["invalid-time", "git.merge-requests.schedule.errors.past-time"],
		["gitlab-unavailable", "git.merge-requests.schedule.errors.gitlab-unavailable"],
		["unavailable", "git.merge-requests.schedule.errors.unavailable"],
		["forbidden", "git.merge-requests.schedule.errors.forbidden"],
		["invalid-message", "git.merge-requests.schedule.errors.invalid-message"],
		["internal", "git.merge-requests.schedule.errors.internal"],
		["Invalid request", "git.merge-requests.schedule.errors.internal"],
	])("shows %s from the server in the section", async (error, text) => {
		setSchedule.mockResolvedValue({ error });
		footer();
		fireEvent.click(scheduling());
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "git.merge-requests.schedule.submit" }));
		});
		expect(screen.getByText(text)).toBeTruthy();
	});

	it("replaces the buttons with the scheduled line, with change and cancel for the author", async () => {
		mergeRequestStore.setState({
			schedule: {
				status: "scheduled",
				runAt: new Date(2026, 9, 24, 9, 0).toISOString(),
				message: "Тарифы",
			} as never,
		});
		footer();
		expect(screen.queryByText("merge")).toBeNull();
		expect(screen.getByText(/git.merge-requests.schedule.scheduled-at/)).toBeTruthy();
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "git.merge-requests.schedule.edit" }));
		});
		expect((screen.getByLabelText(/git.merge-requests.schedule.message/) as HTMLTextAreaElement).value).toBe(
			"Тарифы",
		);
		expect(screen.getByRole("button", { name: "git.merge-requests.schedule.save" })).toBeTruthy();
	});

	it("shows the scheduled line without links to someone else", () => {
		mergeRequestStore.setState({ schedule: { status: "scheduled", runAt: "2026-10-24T06:00:00.000Z" } as never });
		footer("approved", { ...mergeRequest, creator: { name: "П", email: "petrov@bank.ru" } } as never);
		expect(screen.queryByRole("button", { name: "git.merge-requests.schedule.cancel" })).toBeNull();
	});

	// The browser's zone is the test process's own: a test file cannot change it under Jest, so the viewer's time is read
	// on that clock and the server's zone is one the process is not in.
	describe("on the viewer's clock", () => {
		const serverTimeLine = () => screen.queryByText(/git.merge-requests.schedule.server-time/)?.textContent;
		const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
		const serverZone = localZone === "Asia/Yekaterinburg" ? "Asia/Tokyo" : "Asia/Yekaterinburg";
		const time = { hour: "numeric", minute: "2-digit" } as const;
		const localNine = new Date(2026, 9, 24, 9, 0);
		const onServer = new Intl.DateTimeFormat(undefined, { ...time, timeZone: serverZone }).format(localNine);
		const localDateTime = new Intl.DateTimeFormat(undefined, {
			year: "numeric",
			month: "numeric",
			day: "numeric",
			...time,
		}).format(localNine);
		beforeEach(() => jest.setSystemTime(new Date(2026, 9, 23, 11, 0)));

		it("enters the time on the viewer's clock and shows the server's under it", async () => {
			mergeRequestStore.setState({ serverTimeZone: serverZone });
			setSchedule.mockResolvedValue({ schedule: { status: "scheduled", runAt: localNine.toISOString() } });
			footer();
			fireEvent.click(scheduling());
			expect(serverTimeLine()).toContain(`"value":"${onServer}"`);
			await act(async () => {
				fireEvent.click(screen.getByRole("button", { name: "git.merge-requests.schedule.submit" }));
			});
			expect(setSchedule).toHaveBeenCalledWith("t", expect.objectContaining({ runAt: localNine.toISOString() }));
		});

		it("says nothing more when the server's clock shows the same", () => {
			mergeRequestStore.setState({ serverTimeZone: localZone });
			footer();
			fireEvent.click(scheduling());
			expect(serverTimeLine()).toBeUndefined();
		});

		it("shows the scheduled line on the viewer's clock, the server's time under it", () => {
			mergeRequestStore.setState({
				serverTimeZone: serverZone,
				schedule: { status: "scheduled", runAt: localNine.toISOString() } as never,
			});
			footer();
			expect(screen.getByText(/git.merge-requests.schedule.scheduled-at/).textContent).toContain(
				`"when":"${localDateTime}"`,
			);
			expect(serverTimeLine()).toContain(`"value":"${onServer}"`);
		});
	});

	it.each([
		["late", "git.merge-requests.schedule.failed.late"],
		["no-rights", "git.merge-requests.schedule.failed.no-rights"],
		["something-new", "git.merge-requests.schedule.failed.gitlab-rules"],
	])("says in words why the server did not publish on schedule: %s", (result, text) => {
		mergeRequestStore.setState({
			schedule: { status: "failed", result, runAt: "2026-10-24T06:00:00.000Z" } as never,
		});
		footer();
		const alert = screen.getByRole("alert");
		expect(alert.textContent).toContain("git.merge-requests.schedule.failed.title");
		expect(alert.textContent).toContain(text);
		expect(screen.getByText("merge")).toBeTruthy();
	});

	it("says when the server published but the branch keeps local changes", () => {
		mergeRequestStore.setState({ publishedWithLocalChanges: true });
		footer();
		expect(screen.getByText("git.merge-requests.schedule.published-with-local-changes")).toBeTruthy();
	});
});
