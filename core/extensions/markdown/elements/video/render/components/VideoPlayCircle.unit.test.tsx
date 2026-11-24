import VideoPlayCircle from "@ext/markdown/elements/video/render/components/VideoPlayCircle";
import { fireEvent, render, screen } from "@testing-library/react";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

describe("Play over a video that is not ready", () => {
	test("keeps its focus while the video is prepared, ignores clicks and says what it waits for", () => {
		const onPlay = jest.fn();
		const { rerender } = render(<VideoPlayCircle onPlay={onPlay} preparing={null} />);
		const play = screen.getByRole("button", { name: "editor.video.play" });
		play.focus();

		rerender(<VideoPlayCircle onPlay={onPlay} preparing="Preparing video 40%" />);
		fireEvent.click(play);

		expect(document.activeElement).toBe(play);
		expect(play.getAttribute("aria-disabled")).toBe("true");
		expect(onPlay).not.toHaveBeenCalled();
		expect(document.querySelector('[aria-live="polite"]')?.textContent).toBe("Preparing video 40%");
	});
});
