import createChildWindow from "@core-ui/ChildWindow/createChildWindow";
import type GithubSourceAPI from "@ext/git/actions/Source/GitHub/logic/GithubSourceAPI";
import type GithubInstallation from "@ext/git/actions/Source/GitHub/model/GithubInstallation";
import { act, renderHook, waitFor } from "@testing-library/react";
import useGithubInstallations from "./useGithubInstallations";

jest.mock("@core-ui/ChildWindow/createChildWindow", () => jest.fn());

const installation: GithubInstallation = {
	name: "octocat",
	htmlUrl: "https://github.com/octocat",
	avatarUrl: "https://avatars.githubusercontent.com/u/1",
	type: "User",
};

const other: GithubInstallation = {
	name: "octo-org",
	htmlUrl: "https://github.com/octo-org",
	avatarUrl: "https://avatars.githubusercontent.com/u/2",
	type: "Organization",
};

const makeSourceApi = (getInstallations: jest.Mock) => ({ getInstallations }) as unknown as GithubSourceAPI;

const openDropdown = async (onOpenChange: (open: boolean) => void) => {
	await act(async () => {
		onOpenChange(true);
		await Promise.resolve();
	});
};

const closeDropdown = (onOpenChange: (open: boolean) => void) => act(() => onOpenChange(false));

describe("useGithubInstallations", () => {
	const openChildWindow = createChildWindow as jest.MockedFunction<typeof createChildWindow>;

	beforeEach(() => {
		openChildWindow.mockReset().mockResolvedValue(undefined);
	});

	it("loads installations on the first open only", async () => {
		const getInstallations = jest.fn().mockResolvedValue([installation]);
		const { result } = renderHook(() => useGithubInstallations(makeSourceApi(getInstallations), true));

		await openDropdown(result.current.onOpenChange);
		closeDropdown(result.current.onOpenChange);
		await openDropdown(result.current.onOpenChange);

		expect(getInstallations).toHaveBeenCalledTimes(1);
		expect(result.current.options.map((o) => o.value)).toEqual(["octocat"]);
	});

	it("shows an account installed in the browser on the next open, without a callback", async () => {
		const getInstallations = jest.fn().mockResolvedValueOnce([]).mockResolvedValue([installation]);
		const { result } = renderHook(() => useGithubInstallations(makeSourceApi(getInstallations), true));

		await openDropdown(result.current.onOpenChange);
		expect(result.current.options).toEqual([]);

		act(() => result.current.addAccount());
		closeDropdown(result.current.onOpenChange);
		await openDropdown(result.current.onOpenChange);

		await waitFor(() => expect(result.current.options.map((o) => o.value)).toEqual(["octocat"]));
		expect(result.current.isLoading).toBe(false);
	});

	it("keeps refreshing on every open after an account addition started", async () => {
		const getInstallations = jest
			.fn()
			.mockResolvedValueOnce([])
			.mockResolvedValueOnce([])
			.mockResolvedValue([installation]);
		const { result } = renderHook(() => useGithubInstallations(makeSourceApi(getInstallations), true));

		await openDropdown(result.current.onOpenChange);
		act(() => result.current.addAccount());
		closeDropdown(result.current.onOpenChange);
		await openDropdown(result.current.onOpenChange);
		closeDropdown(result.current.onOpenChange);
		await openDropdown(result.current.onOpenChange);

		await waitFor(() => expect(result.current.options.map((o) => o.value)).toEqual(["octocat"]));
		expect(getInstallations).toHaveBeenCalledTimes(3);
	});

	it("bumps reloadKey once on the first reopen after an account addition, even with unchanged installations", async () => {
		const getInstallations = jest.fn().mockResolvedValue([installation]);
		const { result } = renderHook(() => useGithubInstallations(makeSourceApi(getInstallations), true));

		await openDropdown(result.current.onOpenChange);
		expect(result.current.reloadKey).toBe(0);

		act(() => result.current.addAccount());
		closeDropdown(result.current.onOpenChange);
		await openDropdown(result.current.onOpenChange);
		expect(result.current.reloadKey).toBe(1);

		closeDropdown(result.current.onOpenChange);
		await openDropdown(result.current.onOpenChange);
		expect(getInstallations).toHaveBeenCalledTimes(3);
		expect(result.current.reloadKey).toBe(1);
	});

	it("bumps reloadKey once when the child window reports back, not on a later unchanged reopen", async () => {
		const getInstallations = jest.fn().mockResolvedValue([installation]);
		const { result } = renderHook(() => useGithubInstallations(makeSourceApi(getInstallations), true));

		await openDropdown(result.current.onOpenChange);
		act(() => result.current.addAccount());

		const onChildWindowDone = openChildWindow.mock.calls[0][4];
		await act(async () => {
			onChildWindowDone({ search: "" } as Location);
			await Promise.resolve();
		});
		expect(result.current.reloadKey).toBe(1);

		closeDropdown(result.current.onOpenChange);
		await openDropdown(result.current.onOpenChange);
		expect(getInstallations).toHaveBeenCalledTimes(3);
		expect(result.current.reloadKey).toBe(1);
	});

	it("bumps reloadKey when a later reopen brings a new installation", async () => {
		const getInstallations = jest
			.fn()
			.mockResolvedValueOnce([installation])
			.mockResolvedValueOnce([installation])
			.mockResolvedValue([installation, other]);
		const { result } = renderHook(() => useGithubInstallations(makeSourceApi(getInstallations), true));

		await openDropdown(result.current.onOpenChange);
		act(() => result.current.addAccount());
		closeDropdown(result.current.onOpenChange);
		await openDropdown(result.current.onOpenChange);
		expect(result.current.reloadKey).toBe(1);

		closeDropdown(result.current.onOpenChange);
		await openDropdown(result.current.onOpenChange);
		await waitFor(() => expect(result.current.options.map((o) => o.value)).toEqual(["octocat", "octo-org"]));
		expect(result.current.reloadKey).toBe(2);
	});

	it("reloads installations when the child window reports back", async () => {
		const getInstallations = jest.fn().mockResolvedValueOnce([]).mockResolvedValue([installation]);
		const { result } = renderHook(() => useGithubInstallations(makeSourceApi(getInstallations), false));

		await openDropdown(result.current.onOpenChange);
		act(() => result.current.addAccount());

		expect(openChildWindow).toHaveBeenCalledWith(
			"https://github.com/apps/gramax-dev/installations/select_target",
			700,
			550,
			"https://github.com/login/device/success",
			expect.any(Function),
		);

		const onChildWindowDone = openChildWindow.mock.calls[0][4];
		await act(async () => {
			onChildWindowDone({ search: "" } as Location);
			await Promise.resolve();
		});

		await waitFor(() => expect(result.current.options.map((o) => o.value)).toEqual(["octocat"]));
	});
});
