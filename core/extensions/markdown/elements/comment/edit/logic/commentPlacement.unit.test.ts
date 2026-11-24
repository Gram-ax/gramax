import commentPlacement from "@ext/markdown/elements/comment/edit/logic/commentPlacement";

describe("the comment popover hangs off what was commented", () => {
	test("a comment on text keeps the popover under the first word", () => {
		expect(commentPlacement(false).placement).toEqual("bottom-start");
	});

	test("a comment on a block centres the popover, because the block is the width of the article", () => {
		expect(commentPlacement(true).placement).toEqual("bottom");
	});

	test("the fallback keeps the same alignment when the popover has to flip upwards", () => {
		expect(commentPlacement(true).fallbackPlacements).toEqual(["top", "bottom"]);
		expect(commentPlacement(false).fallbackPlacements).toEqual(["top-start", "bottom-start"]);
	});
});
