import resetDiffBaseline from "@ext/git/core/Diff/logic/resetDiffBaseline";
import type { Editor } from "@tiptap/react";

const fakeEditors = (log: string[], destroyed: { old?: boolean; main?: boolean } = {}) => {
	const json = { type: "doc", content: [{ type: "paragraph" }] };
	const content = [{ type: "paragraph" }];
	const main = {
		isDestroyed: !!destroyed.main,
		getJSON: () => json,
		state: { doc: { content: { toJSON: () => content } } },
		commands: new Proxy({} as Record<string, jest.Mock>, {
			get: (_, name: string) => jest.fn(() => log.push(`main.${name}`)),
		}),
	};
	const chain = {
		setMeta: (name: string, value: unknown) => {
			log.push(`old.setMeta:${name}=${value}`);
			return chain;
		},
		setContent: (value: unknown) => {
			log.push(`old.setContent:${JSON.stringify(value) === JSON.stringify(json)}`);
			return chain;
		},
		run: () => true,
	};
	const old = { isDestroyed: !!destroyed.old, chain: () => chain };
	const setBaseline = jest.fn((value: unknown) => log.push(`baseline:${value === content}`));
	return { main: main as unknown as Editor, old: old as unknown as Editor, setBaseline };
};

describe("resetDiffBaseline", () => {
	it("gives the old editor the main document first, then hands the baseline to the options owner", () => {
		const log: string[] = [];
		const { main, old, setBaseline } = fakeEditors(log);
		resetDiffBaseline(main, old, setBaseline);
		expect(log).toEqual(["old.setMeta:ignoreDeleteNode=true", "old.setContent:true", "baseline:true"]);
	});

	it("skips a destroyed old editor and still resets the baseline", () => {
		const log: string[] = [];
		const { main, old, setBaseline } = fakeEditors(log, { old: true });
		resetDiffBaseline(main, old, setBaseline);
		expect(log).toEqual(["baseline:true"]);
	});

	it("does nothing without a live main editor", () => {
		const log: string[] = [];
		const { main, old, setBaseline } = fakeEditors(log, { main: true });
		resetDiffBaseline(main, old, setBaseline);
		resetDiffBaseline(null, old, setBaseline);
		expect(log).toEqual([]);
	});
});
