import getCommentButtonReason from "@ext/markdown/elements/comment/edit/logic/getCommentButtonReason";

const working = {
	marks: [],
	refusedByState: false,
};

describe("a grey comment button always says why", () => {
	test("a selection in an article leaves the button alone", () => {
		expect(getCommentButtonReason(working)).toBeNull();
	});

	test("a catalog without a storage no longer stops the button", () => {
		expect(getCommentButtonReason({ ...working, marks: ["highlight"] })).toBeNull();
	});

	test("a selection that already carries a comment says so", () => {
		expect(getCommentButtonReason({ ...working, marks: ["comment"] })).toEqual("comment-over-comment");
	});

	test("a link in the selection no longer stops the button", () => {
		expect(getCommentButtonReason({ ...working, marks: ["link", "code"] })).toBeNull();
	});

	test("a place that takes no comment at all says that instead of staying silent", () => {
		expect(getCommentButtonReason({ ...working, refusedByState: true })).toEqual("comment-not-here");
	});
});
