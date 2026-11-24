import type { Node } from "prosemirror-model";
import flattenGitConflict from "./flattenGitConflict";

const node = (name: string, attrs: Record<string, unknown> = {}) => ({ attrs, type: { name } }) as unknown as Node;

const conflict = (resolution: string | null) => node("gitConflict", { resolution });

describe("flattenGitConflict", () => {
	test("shows nothing but the conflict until it is decided", () => {
		expect(flattenGitConflict(conflict(null), node("doc"))).toBe("mask");
	});

	test("compares what a decided conflict holds, not the conflict itself", () => {
		expect(flattenGitConflict(conflict("mine"), node("doc"))).toBe("unwrap");
	});

	test("leaves the common ancestor out", () => {
		expect(flattenGitConflict(node("gitConflictBaseSide"), conflict(null))).toBe("skip");
	});

	test("compares the reader's side while nothing is decided", () => {
		expect(flattenGitConflict(node("gitConflictMineSide"), conflict(null))).toBe("unwrap");
		expect(flattenGitConflict(node("gitConflictIncomingSide"), conflict(null))).toBe("skip");
	});

	test("compares the sides the decision keeps", () => {
		expect(flattenGitConflict(node("gitConflictMineSide"), conflict("incoming"))).toBe("skip");
		expect(flattenGitConflict(node("gitConflictIncomingSide"), conflict("incoming"))).toBe("unwrap");
		expect(flattenGitConflict(node("gitConflictIncomingSide"), conflict("mine-incoming"))).toBe("unwrap");
	});

	test("has no say over other nodes", () => {
		expect(flattenGitConflict(node("paragraph"), node("doc"))).toBeUndefined();
	});
});
