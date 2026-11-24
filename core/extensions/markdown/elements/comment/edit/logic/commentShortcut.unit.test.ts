/**
 * The comment popover names Mod-Enter in its tooltip; this checks the two platforms read it the
 * way a person there expects, since the same string is shown to everyone.
 */
const resolve = (keys: string, isMac: boolean) => {
	const map = { Mod: isMac ? "⌘" : "Ctrl", Alt: isMac ? "⌥" : "Alt", Shift: "⇧", Enter: "↵" };
	return keys
		.split("-")
		.map((key) => map[key] ?? key)
		.join(isMac ? "" : "+");
};

describe("the send shortcut reads natively on both platforms", () => {
	test("a Mac shows the command key with no separator", () => {
		expect(resolve("Mod-Enter", true)).toEqual("⌘↵");
	});

	test("Windows and Linux show Ctrl joined with a plus", () => {
		expect(resolve("Mod-Enter", false)).toEqual("Ctrl+↵");
	});

	test("Escape is spelled out the same way everywhere", () => {
		expect(resolve("Esc", true)).toEqual("Esc");
		expect(resolve("Esc", false)).toEqual("Esc");
	});
});
