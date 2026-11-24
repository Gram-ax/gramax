import { useSearchKeyboard } from "@ext/serach/components/hooks/useSearchKeyboard";
import type { SearchFocus } from "@ext/serach/components/hooks/useSearchResults";
import type { SearchState } from "@ext/serach/components/hooks/useSearchState";
import type { SearchSuggestions } from "@ext/serach/components/suggestions/useSearchSuggestions";
import { renderHook } from "@testing-library/react";
import type { KeyboardEvent, MutableRefObject } from "react";

interface KeyOverrides {
	defaultPrevented?: boolean;
	altKey?: boolean;
	ctrlKey?: boolean;
	metaKey?: boolean;
}

const render = (
	args: {
		aiEnabled?: boolean;
		handled?: boolean;
		suggestions?: Partial<SearchSuggestions>;
		focus?: Partial<SearchFocus>;
	} = {},
) => {
	const handleKeyDown = jest.fn(() => args.handled ?? true);
	const focus = {
		handleKeyDown,
		current: undefined,
		keyboardRequest: 0,
		isFirst: false,
		set: jest.fn(),
		focusFirst: jest.fn(() => true),
		...args.focus,
	} as unknown as SearchFocus;
	const suggestions = {
		open: false,
		active: -1,
		items: ["перевод", "перевыпуск", "пересчет"],
		highlight: jest.fn(),
		pick: jest.fn(),
		...args.suggestions,
	};
	const state = { aiEnabled: args.aiEnabled ?? false, focus, suggestions } as unknown as SearchState;

	const { result } = renderHook(() => useSearchKeyboard(state));

	const input = document.createElement("input");
	(result.current.inputRef as MutableRefObject<HTMLInputElement>).current = input;
	document.body.appendChild(input);
	const outside = document.createElement("button");
	document.body.appendChild(outside);

	const press = (code: string, target: EventTarget, overrides: KeyOverrides = {}) => {
		const preventDefault = jest.fn();
		const event = {
			code,
			target,
			preventDefault,
			defaultPrevented: false,
			altKey: false,
			ctrlKey: false,
			metaKey: false,
			...overrides,
		} as unknown as KeyboardEvent<HTMLElement>;

		result.current.onKeyDown(event);
		return preventDefault;
	};

	return { press, input, outside, handleKeyDown, suggestions, focus };
};

afterEach(() => {
	document.body.innerHTML = "";
});

describe("useSearchKeyboard", () => {
	it("moves the result focus on an arrow typed in the input", () => {
		const { press, input, handleKeyDown } = render();

		const preventDefault = press("ArrowDown", input);

		expect(handleKeyDown).toHaveBeenCalledWith(expect.objectContaining({ code: "ArrowDown" }));
		expect(preventDefault).toHaveBeenCalledTimes(1);
	});

	it("opens the focused result on enter typed in the input", () => {
		const { press, input, handleKeyDown } = render();

		const preventDefault = press("Enter", input);

		expect(handleKeyDown).toHaveBeenCalledWith(expect.objectContaining({ code: "Enter" }));
		expect(preventDefault).toHaveBeenCalledTimes(1);
	});

	it("leaves a key the results do not use to the input", () => {
		const { press, input } = render({ handled: false });

		const preventDefault = press("KeyA", input);

		expect(preventDefault).not.toHaveBeenCalled();
	});

	it("takes an arrow pressed somewhere else and hands focus back to the input", () => {
		const { press, outside, input, handleKeyDown } = render();

		const preventDefault = press("ArrowUp", outside);

		expect(handleKeyDown).toHaveBeenCalledWith(expect.objectContaining({ code: "ArrowUp" }));
		expect(preventDefault).toHaveBeenCalledTimes(1);
		expect(document.activeElement).toBe(input);
	});

	it("leaves enter to whatever holds focus outside the input", () => {
		const { press, outside, handleKeyDown } = render();

		const preventDefault = press("Enter", outside);

		expect(handleKeyDown).not.toHaveBeenCalled();
		expect(preventDefault).not.toHaveBeenCalled();
	});

	it("stays out of the way of a handler that already claimed the key", () => {
		const { press, outside, handleKeyDown } = render();

		press("ArrowDown", outside, { defaultPrevented: true });

		expect(handleKeyDown).not.toHaveBeenCalled();
	});

	it.each([["altKey"], ["ctrlKey"], ["metaKey"]])("ignores %s combinations", (modifier) => {
		const { press, input, handleKeyDown } = render();

		press("Enter", input, { [modifier]: true });

		expect(handleKeyDown).not.toHaveBeenCalled();
	});

	it("takes no keys while the ai answer is showing", () => {
		const { press, input, handleKeyDown } = render({ aiEnabled: true });

		const preventDefault = press("ArrowDown", input);

		expect(handleKeyDown).not.toHaveBeenCalled();
		expect(preventDefault).not.toHaveBeenCalled();
	});

	describe("with the suggestions open", () => {
		it("goes down from the input through the suggestions, which the results do not see", () => {
			const { press, input, handleKeyDown, suggestions } = render({ suggestions: { open: true, active: 1 } });

			const down = press("ArrowDown", input);

			expect(suggestions.highlight).toHaveBeenCalledWith(2);
			expect(down).toHaveBeenCalledTimes(1);
			expect(handleKeyDown).not.toHaveBeenCalled();
		});

		it("goes on from the last suggestion to the first result", () => {
			const { press, input, suggestions, focus } = render({ suggestions: { open: true, active: 2 } });

			press("ArrowDown", input);

			expect(focus.focusFirst).toHaveBeenCalledTimes(1);
			expect(suggestions.highlight).toHaveBeenCalledWith(-1);
		});

		it("stays on the last suggestion when there are no results", () => {
			const { press, input, suggestions } = render({
				suggestions: { open: true, active: 2 },
				focus: { focusFirst: jest.fn(() => false) },
			});

			press("ArrowDown", input);

			expect(suggestions.highlight).not.toHaveBeenCalled();
		});

		it("goes up from the first result to the last suggestion", () => {
			const { press, input, handleKeyDown, suggestions, focus } = render({
				suggestions: { open: true },
				focus: { current: { id: "a" } as SearchFocus["current"], keyboardRequest: 1, isFirst: true },
			});

			press("ArrowUp", input);

			expect(focus.set).toHaveBeenCalledWith(undefined);
			expect(suggestions.highlight).toHaveBeenCalledWith(2);
			expect(handleKeyDown).not.toHaveBeenCalled();
		});

		it("leaves the arrows inside the results to them", () => {
			const { press, input, handleKeyDown, suggestions } = render({
				suggestions: { open: true },
				focus: { current: { id: "b" } as SearchFocus["current"], keyboardRequest: 1, isFirst: false },
			});

			press("ArrowUp", input);
			press("ArrowDown", input);

			expect(handleKeyDown).toHaveBeenCalledTimes(2);
			expect(suggestions.highlight).not.toHaveBeenCalled();
		});

		it("starts from the suggestions when a result is only under the pointer", () => {
			const { press, input, handleKeyDown, suggestions } = render({
				suggestions: { open: true },
				focus: { current: { id: "b" } as SearchFocus["current"], keyboardRequest: 0 },
			});

			press("ArrowDown", input);

			expect(suggestions.highlight).toHaveBeenCalledWith(0);
			expect(handleKeyDown).not.toHaveBeenCalled();
		});

		it("goes up from the first suggestion to the input and stays there", () => {
			const { press, input, suggestions } = render({ suggestions: { open: true, active: 0 } });

			press("ArrowUp", input);

			expect(suggestions.highlight).toHaveBeenCalledWith(-1);
		});

		it("takes the highlighted suggestion on enter", () => {
			const { press, input, handleKeyDown, suggestions } = render({ suggestions: { open: true, active: 1 } });

			const preventDefault = press("Enter", input);

			expect(suggestions.pick).toHaveBeenCalledTimes(1);
			expect(preventDefault).toHaveBeenCalledTimes(1);
			expect(handleKeyDown).not.toHaveBeenCalled();
		});

		it("leaves enter to the results while no suggestion is highlighted", () => {
			const { press, input, handleKeyDown, suggestions } = render({ suggestions: { open: true, active: -1 } });

			press("Enter", input);

			expect(suggestions.pick).not.toHaveBeenCalled();
			expect(handleKeyDown).toHaveBeenCalledWith(expect.objectContaining({ code: "Enter" }));
		});

		it("leaves the arrows to the results once the suggestions are closed", () => {
			const { press, input, handleKeyDown, suggestions } = render({ suggestions: { open: false } });

			press("ArrowDown", input);

			expect(suggestions.highlight).not.toHaveBeenCalled();
			expect(handleKeyDown).toHaveBeenCalledWith(expect.objectContaining({ code: "ArrowDown" }));
		});
	});
});
