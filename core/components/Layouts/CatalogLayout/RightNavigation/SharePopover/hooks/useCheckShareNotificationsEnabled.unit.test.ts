import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import { renderHook, waitFor } from "@testing-library/react";
import { useCheckShareNotificationsEnabled } from "./useCheckShareNotificationsEnabled";

const mockHealthcheck = jest.fn<Promise<boolean | null>, [string]>();
let testCredentials = 0;
const credentials = () => ({
	enabled: true,
	gesUrl: `https://ges-${testCredentials}.example`,
	token: `token-${testCredentials}`,
});
const notificationsEnabled = (result: ReturnType<typeof useCheckShareNotificationsEnabled>) =>
	result.notificationsEnabled;

jest.mock("@ext/enterprise/EnterpriseApi", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module marker
	__esModule: true,
	default: jest.fn().mockImplementation(() => ({ checkShareNotificationsEnabled: mockHealthcheck })),
}));

describe("useCheckShareNotificationsEnabled", () => {
	beforeEach(() => {
		testCredentials++;
		mockHealthcheck.mockReset();
		jest.mocked(EnterpriseApi).mockClear();
	});
	afterEach(() => jest.restoreAllMocks());

	it.each([true, false])("caches the %s result across hook mounts", async (connected) => {
		mockHealthcheck.mockResolvedValue(connected);
		const args = credentials();
		const first = renderHook(() => useCheckShareNotificationsEnabled(args));
		await waitFor(() => expect(notificationsEnabled(first.result.current)).toBe(connected));
		first.unmount();

		const second = renderHook(() => useCheckShareNotificationsEnabled(args));
		await waitFor(() => expect(notificationsEnabled(second.result.current)).toBe(connected));
		expect(mockHealthcheck).toHaveBeenCalledTimes(1);
	});

	it.each([true, false])("keeps the %s result when the check is disabled", async (enabled) => {
		mockHealthcheck.mockResolvedValue(enabled);
		const args = credentials();
		const { result, rerender } = renderHook(
			({ checkEnabled }) => useCheckShareNotificationsEnabled({ ...args, enabled: checkEnabled }),
			{ initialProps: { checkEnabled: true } },
		);
		await waitFor(() => expect(notificationsEnabled(result.current)).toBe(enabled));

		rerender({ checkEnabled: false });

		expect(notificationsEnabled(result.current)).toBe(enabled);
		expect(mockHealthcheck).toHaveBeenCalledTimes(1);
	});

	it("does not expose a result from different credentials", async () => {
		mockHealthcheck.mockResolvedValue(true);
		const args = credentials();
		const { result, rerender } = renderHook(
			({ token, enabled }) => useCheckShareNotificationsEnabled({ ...args, token, enabled }),
			{ initialProps: { token: args.token, enabled: true } },
		);
		await waitFor(() => expect(notificationsEnabled(result.current)).toBe(true));

		rerender({ token: `${args.token}-next`, enabled: false });

		expect(notificationsEnabled(result.current)).toBeNull();
		expect(mockHealthcheck).toHaveBeenCalledTimes(1);
	});

	it("does not cache an inconclusive check", async () => {
		mockHealthcheck.mockResolvedValueOnce(null).mockResolvedValueOnce(true);
		const args = credentials();
		const first = renderHook(() => useCheckShareNotificationsEnabled(args));
		expect(first.result.current.isPending).toBe(true);
		await waitFor(() => expect(first.result.current.isPending).toBe(false));
		expect(notificationsEnabled(first.result.current)).toBeNull();
		first.unmount();

		const second = renderHook(() => useCheckShareNotificationsEnabled(args));
		await waitFor(() => expect(notificationsEnabled(second.result.current)).toBe(true));
		expect(mockHealthcheck).toHaveBeenCalledTimes(2);
	});

	it("keeps cache entries separate for different credentials", async () => {
		mockHealthcheck.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
		const args = credentials();
		const first = renderHook(() => useCheckShareNotificationsEnabled({ ...args, token: `${args.token}-first` }));
		await waitFor(() => expect(notificationsEnabled(first.result.current)).toBe(true));
		const second = renderHook(() => useCheckShareNotificationsEnabled({ ...args, token: `${args.token}-second` }));
		await waitFor(() => expect(notificationsEnabled(second.result.current)).toBe(false));
		expect(mockHealthcheck).toHaveBeenCalledTimes(2);
	});

	it("shares one in-flight check between concurrent hooks", async () => {
		let resolve: (connected: boolean) => void;
		mockHealthcheck.mockReturnValue(
			new Promise((done) => {
				resolve = done;
			}),
		);
		const args = credentials();
		const first = renderHook(() => useCheckShareNotificationsEnabled(args));
		const second = renderHook(() => useCheckShareNotificationsEnabled(args));
		expect(mockHealthcheck).toHaveBeenCalledTimes(1);

		resolve!(true);
		await waitFor(() => expect(notificationsEnabled(first.result.current)).toBe(true));
		await waitFor(() => expect(notificationsEnabled(second.result.current)).toBe(true));
	});

	it("reloads the healthcheck after the cache TTL", async () => {
		let now = 1_000;
		jest.spyOn(Date, "now").mockImplementation(() => now);
		mockHealthcheck.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
		const args = credentials();
		const first = renderHook(() => useCheckShareNotificationsEnabled(args));
		await waitFor(() => expect(notificationsEnabled(first.result.current)).toBe(true));
		first.unmount();

		now += 10 * 60 * 1000;
		const second = renderHook(() => useCheckShareNotificationsEnabled(args));
		await waitFor(() => expect(notificationsEnabled(second.result.current)).toBe(false));
		expect(mockHealthcheck).toHaveBeenCalledTimes(2);
	});
});
