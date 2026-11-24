import { useMemo, useSyncExternalStore } from "react";

type MediaValue = string | number | boolean;

// The value is taken on each event, not on each render: `currentTime` moves between two reads of one render.
const mediaStore = <T>(
	video: HTMLVideoElement | null,
	events: readonly string[],
	read: (video: HTMLVideoElement) => T,
) => {
	const take = () => (video ? read(video) : null);
	let value = take();

	return {
		snapshot: () => value,
		subscribe: (notify: () => void) => {
			if (!video) return () => undefined;
			const update = () => {
				value = take();
				notify();
			};
			value = take();
			for (const type of events) video.addEventListener(type, update);
			return () => {
				for (const type of events) video.removeEventListener(type, update);
			};
		},
	};
};

function useMediaValue<T extends MediaValue>(
	video: HTMLVideoElement,
	events: readonly string[],
	read: (video: HTMLVideoElement) => T,
): T;
function useMediaValue<T extends MediaValue>(
	video: HTMLVideoElement | null,
	events: readonly string[],
	read: (video: HTMLVideoElement) => T,
): T | null;
function useMediaValue<T extends MediaValue>(
	video: HTMLVideoElement | null,
	events: readonly string[],
	read: (video: HTMLVideoElement) => T,
): T | null {
	const store = useMemo(() => mediaStore(video, events, read), [video, events, read]);
	return useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
}

export default useMediaValue;
