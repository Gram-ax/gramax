import { act, renderHook } from "@testing-library/react";
import type { FetchSearchSuggestions } from "../fetchSearchSuggestions";
import { type UseSearchSuggestionsArgs, useSearchSuggestions } from "../useSearchSuggestions";

const ITEMS = ["перевыпуск карты", "перевыпуск пароля", "перевод по номеру"];

const flush = () => act(async () => void (await Promise.resolve()));

const setup = (overrides: Partial<UseSearchSuggestionsArgs> = {}) => {
	const fetchSuggestions = jest.fn<ReturnType<FetchSearchSuggestions>, Parameters<FetchSearchSuggestions>>(
		async () => ITEMS,
	);
	const onPick = jest.fn();
	const initial: UseSearchSuggestionsArgs = {
		enabled: true,
		query: "",
		settled: "",
		fetchSuggestions,
		onPick,
		...overrides,
	};
	const hook = renderHook((args: UseSearchSuggestionsArgs) => useSearchSuggestions(args), { initialProps: initial });
	const type = async (text: string, settled = text) => {
		hook.rerender({ ...initial, query: text, settled });
		await flush();
	};
	return { ...hook, fetchSuggestions, onPick, type };
};

describe("useSearchSuggestions", () => {
	it("asks from the first letter and nothing for an empty field", async () => {
		const { result, fetchSuggestions, type } = setup();

		await type("  ");
		expect(fetchSuggestions).not.toHaveBeenCalled();
		expect(result.current.open).toBe(false);

		await type("п");
		expect(fetchSuggestions).toHaveBeenCalledWith("п", expect.any(AbortSignal));
		expect(result.current.items).toEqual(ITEMS);
	});

	it("shows what came for the settled text", async () => {
		const { result, fetchSuggestions, type } = setup();

		await type("пер");

		expect(fetchSuggestions).toHaveBeenCalledWith("пер", expect.any(AbortSignal));
		expect(result.current.open).toBe(true);
		expect(result.current.items).toEqual(ITEMS);
	});

	it("narrows the list to the suggestions that still fit the text typed after the answer", async () => {
		const { result, type } = setup();
		await type("пер");

		await type("перевы", "пер");

		expect(result.current.items).toEqual(["перевыпуск карты", "перевыпуск пароля"]);
	});

	it("shows no list when nothing was found, the field is not enabled, or there is no GES", async () => {
		const empty = setup({ fetchSuggestions: jest.fn(async () => []) });
		await empty.type("пер");
		expect(empty.result.current.open).toBe(false);

		const off = setup({ enabled: false });
		await off.type("пер");
		expect(off.fetchSuggestions).not.toHaveBeenCalled();
		expect(off.result.current.open).toBe(false);

		const noGes = setup({ fetchSuggestions: null });
		await noGes.type("пер");
		expect(noGes.result.current.open).toBe(false);
	});

	it("highlights the suggestion asked for and none at -1", async () => {
		const { result, type } = setup();
		await type("пер");

		act(() => result.current.highlight(2));
		expect(result.current.active).toBe(2);
		act(() => result.current.highlight(-1));
		expect(result.current.active).toBe(-1);
	});

	it("takes the highlighted suggestion and closes the list without asking again for the text it brings", async () => {
		const { result, onPick, fetchSuggestions, rerender, type } = setup();
		await type("пер");
		act(() => result.current.highlight(0));

		act(() => result.current.pick());
		expect(onPick).toHaveBeenCalledWith("перевыпуск карты");
		expect(result.current.open).toBe(false);

		rerender({ enabled: true, query: "перевыпуск карты", settled: "перевыпуск карты", fetchSuggestions, onPick });
		await flush();
		expect(fetchSuggestions).toHaveBeenCalledTimes(1);
		expect(result.current.open).toBe(false);
	});

	it("takes a suggestion by index, as a click does", async () => {
		const { result, onPick, type } = setup();
		await type("пер");

		act(() => result.current.pick(2));

		expect(onPick).toHaveBeenCalledWith("перевод по номеру");
	});

	it("closes the list on dismiss and brings it back when the text changes", async () => {
		const { result, type } = setup();
		await type("пер");

		act(() => result.current.dismiss());
		expect(result.current.open).toBe(false);

		await type("пере");
		expect(result.current.open).toBe(true);
	});

	it("throws away an answer that comes after the list was dismissed", async () => {
		let answer: (items: string[]) => void = () => {};
		const slow = jest.fn(() => new Promise<string[]>((resolve) => (answer = resolve)));
		const { result, type } = setup({ fetchSuggestions: slow });
		await type("пер");

		act(() => result.current.dismiss());
		await act(async () => answer(ITEMS));

		expect(result.current.open).toBe(false);
	});

	it("aborts the request of the text that was typed over", async () => {
		const signals: AbortSignal[] = [];
		const fetchSuggestions = jest.fn(async (_text: string, signal: AbortSignal) => {
			signals.push(signal);
			return ITEMS;
		});
		const { type } = setup({ fetchSuggestions });

		await type("пер");
		await type("пере");

		expect(signals[0].aborted).toBe(true);
		expect(signals[1].aborted).toBe(false);
	});

	it("drops the highlight that points past the suggestions left after typing on", async () => {
		const { result, type } = setup();
		await type("пер");
		act(() => result.current.highlight(2));
		expect(result.current.active).toBe(2);

		await type("перевы", "пер");

		expect(result.current.items).toHaveLength(2);
		expect(result.current.active).toBe(-1);
	});

	it("gives the suggestions back for the same text once the dialog was closed and opened again", async () => {
		const { result, rerender, fetchSuggestions, onPick, type } = setup();
		await type("пер");
		act(() => result.current.dismiss());
		expect(result.current.open).toBe(false);

		rerender({ enabled: false, query: "пер", settled: "пер", fetchSuggestions, onPick });
		rerender({ enabled: true, query: "пер", settled: "пер", fetchSuggestions, onPick });
		await flush();

		expect(result.current.open).toBe(true);
	});
});
