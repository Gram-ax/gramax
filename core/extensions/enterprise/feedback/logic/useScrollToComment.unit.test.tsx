import { act, render } from "@testing-library/react";
import { useScrollToComment } from "./useScrollToComment";

const mockScrollTo = jest.fn();
jest.mock("@components/Article/SearchHandler/logic/ArticleSearchFragmentHander", () => ({
	scrollToElement: (element: HTMLElement) => mockScrollTo(element),
}));

const reload = jest.fn(async () => {});

const Probe = ({ discussion, commentIds = ["5"] }: { discussion: unknown; commentIds?: string[] }) => {
	useScrollToComment(discussion, reload);
	return (
		<>
			{commentIds.map((id) => (
				<div id={`comment-${id}`} key={id} />
			))}
		</>
	);
};

const flushFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
const navigateTo = async (hash: string, event = "pushState") => {
	await act(async () => {
		window.history.replaceState(null, "", hash || window.location.pathname);
		window.dispatchEvent(new Event(event));
	});
	await act(flushFrame);
};

describe("useScrollToComment", () => {
	beforeEach(() => {
		mockScrollTo.mockClear();
		reload.mockClear();
		window.history.replaceState(null, "", window.location.pathname);
	});

	test("scrolls to the comment named by the hash once the discussion is loaded", async () => {
		window.location.hash = "#comment-5";
		render(<Probe discussion={{}} />);
		await flushFrame();

		expect(mockScrollTo).toHaveBeenCalledWith(document.getElementById("comment-5"));
		expect(reload).not.toHaveBeenCalled();
	});

	test.each([
		["the discussion is not loaded", "#comment-5", null],
		["there is no hash", "", {}],
		["the hash is not a comment", "#top", {}],
	])("does not scroll when %s", async (_, hash, discussion) => {
		window.location.hash = hash;
		render(<Probe discussion={discussion} />);
		await flushFrame();

		expect(mockScrollTo).not.toHaveBeenCalled();
		expect(reload).not.toHaveBeenCalled();
	});

	test("a notification clicked on the article that is open scrolls too: only the hash changes", async () => {
		render(<Probe discussion={{}} />);
		await flushFrame();
		expect(mockScrollTo).not.toHaveBeenCalled();

		await navigateTo("#comment-5");

		expect(mockScrollTo).toHaveBeenCalledWith(document.getElementById("comment-5"));
	});

	test("a comment that is not in the loaded discussion makes the discussion load again, once, and then scrolls", async () => {
		const first = {};
		const { rerender } = render(<Probe discussion={first} />);
		await flushFrame();

		await navigateTo("#comment-9");
		expect(reload).toHaveBeenCalledTimes(1);
		expect(mockScrollTo).not.toHaveBeenCalled();

		rerender(<Probe commentIds={["5", "9"]} discussion={{}} />);
		await flushFrame();

		expect(mockScrollTo).toHaveBeenCalledWith(document.getElementById("comment-9"));
		expect(reload).toHaveBeenCalledTimes(1);
	});

	test("a comment that is gone is looked for once more and then left alone", async () => {
		const { rerender } = render(<Probe discussion={{}} />);
		await navigateTo("#comment-99");
		rerender(<Probe discussion={{}} />);
		await flushFrame();

		expect(reload).toHaveBeenCalledTimes(1);
		expect(mockScrollTo).not.toHaveBeenCalled();
	});
});
