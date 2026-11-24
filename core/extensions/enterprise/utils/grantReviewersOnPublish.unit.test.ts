/** @jest-environment node */
import { grantReviewersOnPublish } from "./grantReviewersOnPublish";

jest.mock("@ext/loggers/opentelemetry", () => ({
	...jest.requireActual("@ext/loggers/opentelemetry"),
	addEvent: jest.fn(),
}));

const BRANCH = "feature/x";
const PENDING_KEY = "branch.feature/x.gramaxReviewersPending";

const createGvc = (pending: string | null) => ({
	getConfigVal: jest.fn().mockResolvedValue(pending),
	setConfigVal: jest.fn().mockResolvedValue(undefined),
});

describe("grantReviewersOnPublish", () => {
	test("the publish that creates the merge request gives the role", async () => {
		const gvc = createGvc(null);
		const grant = jest.fn().mockResolvedValue(undefined);

		await grantReviewersOnPublish({ isCreated: true, branch: BRANCH, gvc, grant });

		expect(grant).toHaveBeenCalledTimes(1);
		expect(gvc.setConfigVal).not.toHaveBeenCalledWith(PENDING_KEY, { kind: "bool", val: true });
	});

	test("a failure on creation is shown and leaves the attempt pending", async () => {
		const gvc = createGvc(null);
		const grant = jest.fn().mockRejectedValue(new Error("GES is down"));

		await expect(grantReviewersOnPublish({ isCreated: true, branch: BRANCH, gvc, grant })).rejects.toThrow(
			"GES is down",
		);
		expect(gvc.setConfigVal).toHaveBeenCalledWith(PENDING_KEY, { kind: "bool", val: true });
	});

	test("a later publish does nothing when nothing is pending", async () => {
		const gvc = createGvc(null);
		const grant = jest.fn();

		await grantReviewersOnPublish({ isCreated: false, branch: BRANCH, gvc, grant });

		expect(grant).not.toHaveBeenCalled();
		expect(gvc.setConfigVal).not.toHaveBeenCalled();
	});

	test("a later publish retries a pending attempt and clears it on success", async () => {
		const gvc = createGvc("true");
		const grant = jest.fn().mockResolvedValue(undefined);

		await grantReviewersOnPublish({ isCreated: false, branch: BRANCH, gvc, grant });

		expect(grant).toHaveBeenCalledTimes(1);
		expect(gvc.setConfigVal).toHaveBeenCalledWith(PENDING_KEY, { kind: "bool", val: false });
	});

	test("a failed retry keeps the attempt pending and does not break the publish", async () => {
		const gvc = createGvc("true");
		const grant = jest.fn().mockRejectedValue(new Error("GES is down"));

		await expect(
			grantReviewersOnPublish({ isCreated: false, branch: BRANCH, gvc, grant }),
		).resolves.toBeUndefined();
		expect(gvc.setConfigVal).toHaveBeenCalledWith(PENDING_KEY, { kind: "bool", val: true });
	});
});
