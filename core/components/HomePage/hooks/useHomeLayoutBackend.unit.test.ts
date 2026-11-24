import { renderHook } from "@testing-library/react";
import { useHomeLayoutBackend } from "./useHomeLayoutBackend";

const mockApi = {
	saveWorkspaceSections: jest.fn(() => ({ pathname: "local" })),
	saveEnterpriseWorkspaceSections: jest.fn(() => ({ pathname: "ges" })),
	saveEnterpriseCloudWorkspaceSections: jest.fn(() => ({ pathname: "cloud" })),
};
let mockIsCloud = false;
let mockIsGes = false;

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => ({
	useApiUrlCreator: () => mockApi,
}));
jest.mock("@core-ui/ContextServices/Workspace", () => ({
	current: () => ({ enterpriseCloud: { url: mockIsCloud ? "cloud" : undefined } }),
}));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	get value() {
		return { conf: { enterprise: { gesUrl: mockIsGes ? "ges" : undefined } } };
	},
}));

beforeEach(() => {
	jest.clearAllMocks();
	mockIsCloud = false;
	mockIsGes = false;
});

test("keeps the URL reference on rerender with unchanged parameters", () => {
	const { result, rerender } = renderHook(() => useHomeLayoutBackend("global"));
	const url = result.current;
	rerender();
	expect(result.current).toBe(url);
	expect(mockApi.saveWorkspaceSections).toHaveBeenCalledTimes(1);
});

test("updates the endpoint when the scope or workspace backend changes", () => {
	mockIsGes = true;
	const { result, rerender } = renderHook(
		({ scope }: { scope: "global" | "personal" }) => useHomeLayoutBackend(scope),
		{
			initialProps: { scope: "global" },
		},
	);
	expect(result.current.pathname).toBe("ges");
	rerender({ scope: "personal" });
	expect(result.current.pathname).toBe("local");
	mockIsCloud = true;
	rerender({ scope: "personal" });
	expect(result.current.pathname).toBe("cloud");
});
