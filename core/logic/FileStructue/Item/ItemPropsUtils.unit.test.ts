import setItemProp, { stringifyScalarTitle } from "@core/FileStructue/Item/ItemPropsUtils";

describe("a title that YAML read as a number", () => {
	test("stringifyScalarTitle turns `title: 2026` into the text the editor shows", () => {
		const props = { title: 2026, order: 2026 } as unknown as { title: string; order: number };
		stringifyScalarTitle(props);
		expect(props).toEqual({ title: "2026", order: 2026 });
	});

	test("a boolean title is text too", () => {
		const props = { title: true } as unknown as { title: string };
		stringifyScalarTitle(props);
		expect(props.title).toBe("true");
	});

	test("a real string, an empty one and a missing title stay as they are", () => {
		const text = { title: "Intro" };
		const empty = { title: "" };
		const none: { title?: string } = {};
		for (const props of [text, empty, none]) stringifyScalarTitle(props);
		expect(text.title).toBe("Intro");
		expect(empty.title).toBe("");
		expect("title" in none).toBe(false);
	});

	test("setItemProp stores the title as text", () => {
		const props: Record<string, unknown> = { order: 1 };
		setItemProp(props, "title", 2025);
		expect(props.title).toBe("2025");
	});

	test("setItemProp leaves other numeric props numeric", () => {
		const props: Record<string, unknown> = {};
		setItemProp(props, "order", 2025);
		expect(props.order).toBe(2025);
	});
});
