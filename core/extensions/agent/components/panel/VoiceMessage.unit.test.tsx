import { fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import type { VoiceAttachment } from "../utils/attachment";
import { VoiceMessage } from "./VoiceMessage";

const mockSeek = jest.fn();
jest.mock("../hooks/useVoicePlayback", () => ({
	useVoicePlayback: () => ({ ready: true, playing: false, currentTime: 10, toggle: jest.fn(), seek: mockSeek }),
}));

const voice: VoiceAttachment = {
	originalFilename: "voice-message.webm",
	storagePath: "sessions/s1/files/v1/voice-message.webm",
	size: 1,
	mime: "audio/webm",
	voice: { transcript: null, transcriptInMessage: false, peaks: new Array(40).fill(0.5), duration: 20 },
};

const renderVoiceMessage = () =>
	render(
		<TooltipProvider>
			<VoiceMessage attachment={voice} className="w-full" />
		</TooltipProvider>,
	);

describe("VoiceMessage seeking", () => {
	beforeEach(() => mockSeek.mockReset());

	it("seeks to the clicked point of the waveform", () => {
		renderVoiceMessage();
		const slider = screen.getByRole("slider", { name: "Playback position" });
		const track = slider.closest("[aria-disabled]") as HTMLElement;
		jest.spyOn(track, "getBoundingClientRect").mockReturnValue({ left: 100, width: 200 } as DOMRect);
		track.setPointerCapture = jest.fn();

		fireEvent(track, new MouseEvent("pointerdown", { bubbles: true, clientX: 150 }));

		expect(mockSeek).toHaveBeenCalledWith(5);
	});

	it("seeks with the arrows, Home and End", () => {
		renderVoiceMessage();
		const slider = screen.getByRole("slider", { name: "Playback position" });

		fireEvent.keyDown(slider, { key: "ArrowRight" });
		fireEvent.keyDown(slider, { key: "ArrowLeft" });
		fireEvent.keyDown(slider, { key: "Home" });
		fireEvent.keyDown(slider, { key: "End" });

		expect(mockSeek.mock.calls).toEqual([[11], [9], [0], [20]]);
	});
});
