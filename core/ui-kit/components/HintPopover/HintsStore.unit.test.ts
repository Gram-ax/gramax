import { act, renderHook } from "@testing-library/react";
import { HintId, seedHintsForExistingUsers, useHintsStore } from "./HintsStore";
import { useHint } from "./useHint";

const OTHER = "other-hint" as HintId;

const storedDismissed = (): HintId[] => JSON.parse(localStorage.getItem("hints") ?? "{}").state?.dismissed ?? [];

const restartApp = async () => {
	useHintsStore.setState({ closed: [], requested: [] });
	await useHintsStore.persist.rehydrate();
};

const launchApp = async () => {
	const stored = localStorage.getItem("hints");
	useHintsStore.setState({ dismissed: [], closed: [], requested: [] });
	if (stored === null) localStorage.removeItem("hints");
	else localStorage.setItem("hints", stored);
	await useHintsStore.persist.rehydrate();
	seedHintsForExistingUsers();
};

const renderSyncHint = () => renderHook(() => useHint(HintId.SyncIncomingChanges, true));

describe("Hints", () => {
	beforeEach(() => {
		useHintsStore.setState({ dismissed: [], closed: [], requested: [] });
		localStorage.clear();
	});

	test("shows one hint at a time and the next one once the first is closed", () => {
		const first = renderSyncHint();
		const second = renderHook(() => useHint(OTHER, true));

		expect(first.result.current.open).toBe(true);
		expect(second.result.current.open).toBe(false);

		act(() => first.result.current.dismiss(false));

		expect(first.result.current.open).toBe(false);
		expect(second.result.current.open).toBe(true);
	});

	test("closes a hint once its condition is gone", () => {
		const hint = renderHook(({ when }) => useHint(HintId.SyncIncomingChanges, when), {
			initialProps: { when: true },
		});
		expect(hint.result.current.open).toBe(true);

		hint.rerender({ when: false });

		expect(hint.result.current.open).toBe(false);
	});

	test("keeps a hint closed with «do not show again» across restarts", async () => {
		const hint = renderSyncHint();
		act(() => hint.result.current.dismiss(true));
		hint.unmount();

		expect(storedDismissed()).toEqual([HintId.SyncIncomingChanges]);

		await act(restartApp);

		expect(renderSyncHint().result.current.open).toBe(false);
	});

	test("brings a hint closed without the checkbox back only after a restart", async () => {
		const hint = renderSyncHint();
		act(() => hint.result.current.dismiss(false));
		hint.unmount();

		expect(storedDismissed()).toEqual([]);
		const sameSession = renderSyncHint();
		expect(sameSession.result.current.open).toBe(false);
		sameSession.unmount();

		await act(restartApp);

		expect(renderSyncHint().result.current.open).toBe(true);
	});

	test("hides the hint from users who fetched catalogs before hints came out", async () => {
		localStorage.setItem("CatalogFetchTimers", JSON.stringify({ docs: Date.now() }));

		await act(launchApp);

		expect(storedDismissed()).toEqual([HintId.SyncIncomingChanges]);
		expect(renderSyncHint().result.current.open).toBe(false);
	});

	test("keeps showing the hint to a new user after they fetch their first catalog", async () => {
		await act(launchApp);
		localStorage.setItem("CatalogFetchTimers", JSON.stringify({ docs: Date.now() }));

		await act(launchApp);

		expect(storedDismissed()).toEqual([]);
		expect(renderSyncHint().result.current.open).toBe(true);
	});
});
