import BranchUpdaterService, {
	type OnBranchUpdateListener,
} from "@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService";
import OnBranchUpdateCaller from "@ext/git/actions/Branch/BranchUpdaterService/model/OnBranchUpdateCaller";
import type GitBranchData from "@ext/git/core/GitBranch/model/GitBranchData";
import { act, render } from "@testing-library/react";
import CommentsCounterProvider from "./CommentsCounterProvider";

const mockRequests: (() => void)[] = [];

// The request side of `useApi` as it is: a call made while one is in flight is dropped.
jest.mock("@core-ui/hooks/useApi", () => {
	const actual = jest.requireActual("@core-ui/hooks/useApi");
	const { useCallback, useRef, useState } = jest.requireActual("react");
	return {
		...actual,
		useApi: () => {
			const [status, setStatus] = useState(actual.RequestStatus.Init);
			const statusRef = useRef(status);
			statusRef.current = status;
			const call = useCallback(async () => {
				if (statusRef.current === actual.RequestStatus.Loading) return;
				setStatus(actual.RequestStatus.Loading);
				await new Promise<void>((resolve) => mockRequests.push(resolve));
				setStatus(actual.RequestStatus.Ready);
			}, []);
			return { call, status, reset: () => {} };
		},
	};
});
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { value: { conf: { isReadOnly: false } } },
}));
jest.mock("@core-ui/hooks/usePlatform", () => ({
	usePlatform: () => ({ isDocportal: false, isStatic: false, isStaticCli: false }),
}));
jest.mock("@ext/git/actions/Revisions/logic/hooks/useIsRevision", () => ({ useIsRevision: () => false }));

const answer = async (request: number) => {
	await act(async () => {
		mockRequests[request]();
	});
};

describe("The comments counter", () => {
	let onBranchUpdate: OnBranchUpdateListener;

	beforeEach(() => {
		mockRequests.length = 0;
		jest.spyOn(BranchUpdaterService, "addListener").mockImplementation((listener) => {
			onBranchUpdate = listener;
		});
	});

	afterEach(() => jest.restoreAllMocks());

	test("recounts for a checkout made while the previous recount was running", async () => {
		render(<CommentsCounterProvider>{null}</CommentsCounterProvider>);
		expect(mockRequests).toHaveLength(1);

		await act(async () => {
			await onBranchUpdate({} as GitBranchData, OnBranchUpdateCaller.Checkout);
		});
		expect(mockRequests).toHaveLength(1);

		await answer(0);
		expect(mockRequests).toHaveLength(2);

		await answer(1);
		expect(mockRequests).toHaveLength(2);
	});
});
