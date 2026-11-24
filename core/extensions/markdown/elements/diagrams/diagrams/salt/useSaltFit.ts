import { useLayoutEffect, useRef } from "react";

/**
 * Shrinks the mockup as a whole when `fit` is on and its canvas is narrower than the mockup: a printed page, the
 * preview of the editing window. Without `fit` the mockup keeps its own size and the canvas scrolls sideways, as a
 * table does. `transform` keeps the mockup's own layout, so its natural size is
 * read as is and the frame takes the scaled size.
 */
const useSaltFit = (html: string, fit: boolean) => {
	const canvasRef = useRef<HTMLElement>(null);
	const frameRef = useRef<HTMLDivElement>(null);

	useLayoutEffect(() => {
		const canvas = canvasRef.current;
		const frame = frameRef.current;
		const mockup = frame?.firstElementChild as HTMLElement | null;
		if (!html || !canvas || !frame || !mockup) return;

		const style = getComputedStyle(canvas);
		const padding = Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.paddingRight);

		const shrinkToCanvas = () => {
			const available = canvas.clientWidth - padding;
			const width = mockup.offsetWidth;
			const height = mockup.offsetHeight;
			const ratio = fit && width > 0 && available > 0 ? Math.min(1, available / width) : 1;

			const shrunk = ratio < 1;
			frame.style.width = shrunk ? `${width * ratio}px` : "";
			frame.style.height = shrunk ? `${height * ratio}px` : "";
			mockup.style.transform = shrunk ? `scale(${ratio})` : "";
		};

		shrinkToCanvas();
		if (!fit) return;
		let frameId = 0;
		const observer = new ResizeObserver(() => {
			cancelAnimationFrame(frameId);
			frameId = requestAnimationFrame(shrinkToCanvas);
		});
		observer.observe(canvas);
		observer.observe(mockup);
		return () => {
			observer.disconnect();
			cancelAnimationFrame(frameId);
		};
	}, [html, fit]);

	return { canvasRef, frameRef };
};

export default useSaltFit;
