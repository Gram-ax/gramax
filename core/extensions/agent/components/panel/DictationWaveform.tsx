import { cn } from "@core-ui/utils/cn";
import { type RefObject, useEffect, useRef } from "react";

const BAR_WIDTH = 2;
const BAR_STEP = 4;
const MIN_BAR_HEIGHT = 2;
const BAR_RADIUS = BAR_WIDTH / 2;
const VERTICAL_INSET = 6;

const drawBar = (context: CanvasRenderingContext2D, x: number, y: number, barHeight: number) => {
	if (typeof context.roundRect === "function") {
		context.beginPath();
		context.roundRect(x, y, BAR_WIDTH, barHeight, BAR_RADIUS);
		context.fill();
		return;
	}
	context.fillRect(x, y, BAR_WIDTH, barHeight);
};

const useWaveformDrawing = (canvasRef: RefObject<HTMLCanvasElement>, levels: readonly number[] | null) => {
	useEffect(() => {
		const canvas = canvasRef.current;
		const context = canvas?.getContext("2d");
		if (!canvas || !context || !levels) return;

		const color = getComputedStyle(canvas).color;
		const ratio = window.devicePixelRatio || 1;
		let width = 0;
		let height = 0;
		let drawnCount = -1;
		let frameId = 0;

		const draw = () => {
			context.clearRect(0, 0, width, height);
			context.fillStyle = color;
			const maxBarHeight = Math.max(MIN_BAR_HEIGHT, height - VERTICAL_INSET);
			const count = Math.floor(width / BAR_STEP);
			for (let index = 0; index < count; index++) {
				const level = levels[levels.length - count + index] ?? 0;
				const barHeight = Math.max(MIN_BAR_HEIGHT, level * maxBarHeight);
				drawBar(context, width - (count - index) * BAR_STEP, (height - barHeight) / 2, barHeight);
			}
		};

		const observer = new ResizeObserver(([entry]) => {
			({ width, height } = entry.contentRect);
			canvas.width = Math.round(width * ratio);
			canvas.height = Math.round(height * ratio);
			context.setTransform(ratio, 0, 0, ratio, 0, 0);
			draw();
		});

		const tick = () => {
			if (levels.length !== drawnCount) {
				drawnCount = levels.length;
				draw();
			}
			frameId = requestAnimationFrame(tick);
		};

		observer.observe(canvas);
		frameId = requestAnimationFrame(tick);
		return () => {
			cancelAnimationFrame(frameId);
			observer.disconnect();
		};
	}, [levels, canvasRef]);
};

export const DictationWaveform = ({ levels }: { levels: readonly number[] | null }) => {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	useWaveformDrawing(canvasRef, levels);

	return (
		<canvas
			className={cn("h-7 min-w-0 flex-1 mx-1 text-status-neutral-muted", !levels && "opacity-40")}
			ref={canvasRef}
		/>
	);
};
