import type EnterpriseService from "@ext/enterprise/EnterpriseService";
import { GesError, type GesErrorCode } from "@ext/enterprise/errors/GesError";
import { act, renderHook } from "@testing-library/react";
import { useFeedbackReports } from "./useFeedbackReports";

const QUERY = { catalog: [], article: [], author: [], search: "", order: "desc" as const, from: "", to: "" };

const setup = (code: GesErrorCode) => {
	const fail = jest.fn(async () => {
		throw new GesError(code);
	});
	const service = {
		getFeedbackRatingsReport: fail,
		getFeedbackCommentThread: fail,
		setFeedbackProcessed: fail,
	} as unknown as EnterpriseService;
	return renderHook(() => useFeedbackReports({ enterpriseService: service, token: "t" })).result;
};

describe("feedback reports of the admin", () => {
	test.each<GesErrorCode>(["unauthorized", "unavailable", "offline"])(
		"show a failed call as the %s error of the reports, not as an empty report",
		async (code) => {
			const reports = setup(code);

			await act(async () => expect(await reports.current.getFeedbackRatingsReport(QUERY)).toBeNull());

			expect(reports.current.reportError).toBe(code);
		},
	);

	test("report a refused mark as null and leave the report on the screen", async () => {
		const reports = setup("invalid");

		await act(async () =>
			expect(
				await reports.current.setFeedbackProcessed({ kind: "ratings", ids: ["3"], processed: true }),
			).toBeNull(),
		);

		expect(reports.current.reportError).toBeNull();
	});

	test("take a discussion GES no longer has for a deleted one, not for an error", async () => {
		const reports = setup("not-found");

		await act(async () => expect(await reports.current.getFeedbackCommentThread("7")).toBeNull());

		expect(reports.current.reportError).toBeNull();
	});

	test("show any other failure of the discussion as the error of the reports, until it is cleared", async () => {
		const reports = setup("unavailable");

		await act(async () => void (await reports.current.getFeedbackCommentThread("7")));
		expect(reports.current.reportError).toBe("unavailable");

		act(() => reports.current.clearReportError());
		expect(reports.current.reportError).toBeNull();
	});
});
