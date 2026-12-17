import { clientCache } from "@core-ui/cache/ClientCache";
import { SettingsContext, type SettingsContextType } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { getQuizFixture } from "@sb/quizAnalyticsFixtures";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import type { QuizFormAnswers } from "../types/QuizComponentTypes";
import { useFormAnswers } from "./useFormAnswers";

type Deferred = { resolve: (dto: QuizFormAnswers) => void };

const dto = getQuizFixture("portal-feedback").dto;
const sliceOf = (count: number): QuizFormAnswers => ({ versions: dto.versions, answers: dto.answers.slice(0, count) });

const setup = () => {
	const pending: Deferred[] = [];
	const getQuizFormAnswers = jest.fn(
		() =>
			new Promise<QuizFormAnswers>((resolve) => {
				pending.push({ resolve });
			}),
	);
	const wrapper = ({ children }: { children: ReactNode }) => (
		<SettingsContext.Provider value={{ getQuizFormAnswers } as unknown as SettingsContextType}>
			{children}
		</SettingsContext.Provider>
	);
	const hook = renderHook(({ from }) => useFormAnswers(1, { from }), {
		wrapper,
		initialProps: { from: undefined as Date | undefined },
	});
	return { pending, hook, getQuizFormAnswers, wrapper };
};

describe("useFormAnswers", () => {
	afterEach(() => clientCache.clear());

	it("drops an older response that resolves after a newer one", async () => {
		const { pending, hook } = setup();
		hook.rerender({ from: new Date(2026, 8, 20) });
		expect(pending).toHaveLength(2);

		await act(async () => pending[1].resolve(sliceOf(5)));
		await act(async () => pending[0].resolve(sliceOf(9)));

		await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
		expect(hook.result.current.data.answers).toHaveLength(5);
	});

	it("opens the form again from the cache and asks the server once more only on reload", async () => {
		const { pending, hook, getQuizFormAnswers, wrapper } = setup();
		await act(async () => pending[0].resolve(sliceOf(5)));
		hook.unmount();

		const again = renderHook(() => useFormAnswers(1, {}), { wrapper });
		await waitFor(() => expect(again.result.current.isLoading).toBe(false));
		expect(again.result.current.data.answers).toHaveLength(5);
		expect(getQuizFormAnswers).toHaveBeenCalledTimes(1);

		act(() => again.result.current.reload());
		expect(getQuizFormAnswers).toHaveBeenCalledTimes(2);
		await act(async () => pending[1].resolve(sliceOf(7)));
		expect(again.result.current.data.answers).toHaveLength(7);
	});

	it("keeps the versions with no answers when the period is empty", async () => {
		const { pending, hook } = setup();
		await act(async () => pending[0].resolve(sliceOf(5)));
		hook.rerender({ from: new Date(2030, 0, 1) });
		await act(async () => pending[1].resolve({ versions: [], answers: [] }));

		expect(hook.result.current.isLoading).toBe(false);
		expect(hook.result.current.error).toBeNull();
		expect(hook.result.current.data.answers).toEqual([]);
		expect(hook.result.current.data.versions).toHaveLength(dto.versions.length);
	});

	it("settles on no data, no error, not loading when the first response has no versions", async () => {
		const { pending, hook } = setup();
		expect(hook.result.current.isLoading).toBe(true);
		await act(async () => pending[0].resolve({ versions: [], answers: [] }));

		expect(hook.result.current).toMatchObject({ data: null, isLoading: false, error: null });
	});

	it("lands in the error state when the request fails", async () => {
		const failure = new Error("network");
		const getQuizFormAnswers = jest.fn().mockRejectedValue(failure);
		const wrapper = ({ children }: { children: ReactNode }) => (
			<SettingsContext.Provider value={{ getQuizFormAnswers } as unknown as SettingsContextType}>
				{children}
			</SettingsContext.Provider>
		);
		const hook = renderHook(() => useFormAnswers(1, {}), { wrapper });

		await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
		expect(hook.result.current.error).toBe(failure);
	});
});
