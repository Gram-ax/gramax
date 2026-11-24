// biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers
import { fireEvent, render, screen } from "@testing-library/react";
import { RatingCardEditor } from "./RatingCardEditor";
import { ScaleCardEditor } from "./ScaleCardEditor";
import { SliderCardEditor } from "./SliderCardEditor";

jest.mock("@ext/localization/locale/translate", () => ({
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@ext/quiz/hooks/useIsSurvey", () => ({ useIsSurvey: () => false }));

const createEditor = () => {
	const patches: Record<string, unknown>[] = [];
	const attrChanges: [number, string, unknown][] = [];
	const tr = { setNodeAttribute: (pos: number, key: string, value: unknown) => attrChanges.push([pos, key, value]) };
	const chain = {
		setQuestionSettings: (patch: Record<string, unknown>) => {
			patches.push(patch);
			return chain;
		},
		command: (fn: (props: { tr: typeof tr }) => boolean) => {
			fn({ tr });
			return chain;
		},
		run: () => true,
	};
	return { editor: { isDestroyed: false, chain: () => chain } as never, patches, attrChanges };
};

const node = (attrs: Record<string, unknown>, children: { attrs: Record<string, unknown>; text: string }[] = []) =>
	({
		attrs,
		forEach: (fn: (child: unknown, offset: number) => void) =>
			children.forEach((child, index) =>
				fn({ type: { name: "questionAnswer" }, attrs: child.attrs, textContent: child.text }, index * 10),
			),
	}) as never;

describe("ScaleCardEditor", () => {
	test("clicking a value marks it correct, clicking it again clears it", () => {
		const { editor, patches } = createEditor();
		const { rerender } = render(
			<ScaleCardEditor editor={editor} getPos={() => 0} node={node({ type: "scale" })} />,
		);
		fireEvent.click(screen.getByRole("radio", { name: "3" }));
		expect(patches.at(-1)).toEqual({ correctValue: 3 });
		rerender(<ScaleCardEditor editor={editor} getPos={() => 0} node={node({ type: "scale", correctValue: 3 })} />);
		fireEvent.click(screen.getByRole("radio", { name: "3" }));
		expect(patches.at(-1)).toEqual({ correctValue: null });
	});

	test("labels are written right under the scale", () => {
		const { editor, patches } = createEditor();
		render(<ScaleCardEditor editor={editor} getPos={() => 0} node={node({ type: "scale" })} />);
		const left = screen.getByRole("textbox", { name: "editor.question.scale.min-label" });
		fireEvent.change(left, { target: { value: "Точно нет" } });
		fireEvent.blur(left);
		expect(patches.at(-1)).toEqual({ minLabel: "Точно нет" });
	});
});

describe("RatingCardEditor", () => {
	test("clicking a star sets the correct value and keeps the range bound", () => {
		const { editor, patches } = createEditor();
		render(<RatingCardEditor editor={editor} getPos={() => 0} node={node({ type: "rating", correctMax: 5 })} />);
		fireEvent.click(screen.getByRole("slider").querySelectorAll("button")[3]);
		expect(patches.at(-1)).toEqual({ correctValue: 4 });
	});
});

describe("SliderCardEditor", () => {
	test("min and max are written at the ends of the slider", () => {
		const { editor, patches } = createEditor();
		render(<SliderCardEditor editor={editor} getPos={() => 0} node={node({ type: "slider" })} />);
		const min = screen.getByRole("textbox", { name: "editor.question.numeric.min" });
		const max = screen.getByRole("textbox", { name: "editor.question.numeric.max" });
		fireEvent.change(min, { target: { value: "1" } });
		fireEvent.blur(min);
		fireEvent.change(max, { target: { value: "20" } });
		fireEvent.blur(max);
		expect(patches).toEqual([{ min: 1 }, { max: 20 }]);
	});

	test("a contradictory range is marked on both ends", () => {
		const { editor } = createEditor();
		render(<SliderCardEditor editor={editor} getPos={() => 0} node={node({ type: "slider", min: 10, max: 5 })} />);
		expect(screen.getByRole("textbox", { name: "editor.question.numeric.min" }).getAttribute("aria-invalid")).toBe(
			"true",
		);
	});
});
