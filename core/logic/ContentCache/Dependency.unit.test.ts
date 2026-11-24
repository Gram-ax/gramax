import { type Dependency, DependencySet } from "./Dependency";

const tables = (fingerprint: string): Dependency => ({ kind: "file", key: "docs/tables.yaml", fingerprint });

describe("DependencySet", () => {
	test("stays complete when a source is recorded twice with the same contents", () => {
		const recorded = new DependencySet();
		recorded.dependOn(tables("v1"));
		recorded.dependOn(tables("v1"));

		expect(recorded.snapshot()).toEqual({ list: [tables("v1")], complete: true });
	});

	test("turns incomplete when a source is recorded with two different contents", () => {
		const recorded = new DependencySet();
		recorded.dependOn(tables("v1"));
		recorded.dependOn(tables("v2"));

		expect(recorded.snapshot().complete).toBe(false);
	});
});
