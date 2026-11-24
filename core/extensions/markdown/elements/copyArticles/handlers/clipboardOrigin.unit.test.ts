import {
	type ClipboardOrigin,
	isSameClipboardOrigin,
} from "@ext/markdown/elements/copyArticles/handlers/clipboardOrigin";

const here: ClipboardOrigin = { domain: "tauri://localhost", workspace: "/Users/me/Gramax", installation: "one" };

describe("A copy is from this same Gramax", () => {
	test("when the server, the workspace and the installation match", () => {
		expect(isSameClipboardOrigin(here, { ...here })).toBe(true);
	});

	test("not when another desktop shares the clipboard with the same workspace path", () => {
		expect(isSameClipboardOrigin(here, { ...here, installation: "two" })).toBe(false);
	});

	test("when it was made by an older version, which named no installation", () => {
		expect(isSameClipboardOrigin({ domain: here.domain, workspace: here.workspace }, here)).toBe(true);
	});

	test.each([
		["another workspace", { ...here, workspace: "/Users/me/Other" }],
		["another server", { ...here, domain: "https://other.example" }],
	])("not from %s", (_, target) => {
		expect(isSameClipboardOrigin(here, target)).toBe(false);
	});
});
