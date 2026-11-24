import { useCloneRepo } from "@ext/git/actions/Clone/logic/useCloneRepo";
import { renderHook } from "@testing-library/react";

let mockPlatform = "web";
const mockCall = jest.fn();
const startCloneUrl = jest.fn();

jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({ pushPath: jest.fn() }) }));
jest.mock("@core-ui/hooks/usePlatform", () => ({
	usePlatform: () => ({
		isWeb: mockPlatform === "web",
		isTauri: mockPlatform === "tauri",
		isNext: mockPlatform === "next",
	}),
}));
jest.mock("@core-ui/hooks/useApi", () => ({ useDeferApi: () => ({ call: mockCall }) }));

const storageData = { name: "gramax-board" } as never;

const skipLfsPullOfClone = async (props: Parameters<typeof useCloneRepo>[0]) => {
	mockCall.mockClear();
	startCloneUrl.mockClear();
	const { result } = renderHook(() => useCloneRepo(props));
	await result.current.startClone();
	mockCall.mock.calls[0][0].url({ startClone: startCloneUrl });
	return startCloneUrl.mock.calls[0][5];
};

describe("useCloneRepo pulls LFS objects on demand where the platform can", () => {
	test.each([
		["web", true],
		["tauri", true],
		["next", false],
	])("a clone on %s without an explicit choice has skipLfsPull = %s", async (name, expected) => {
		mockPlatform = name;
		expect(await skipLfsPullOfClone({ storageData })).toBe(expected);
	});

	test("an explicit choice wins over the platform", async () => {
		mockPlatform = "web";
		expect(await skipLfsPullOfClone({ storageData, skipLfsPull: false })).toBe(false);
	});
});
