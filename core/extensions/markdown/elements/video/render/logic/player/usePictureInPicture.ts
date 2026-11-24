import { isInPictureInPicture } from "@ext/markdown/elements/video/render/logic/player/pictureInPicture";
import { useEffect, useState } from "react";

const usePictureInPicture = (video: HTMLVideoElement) => {
	const [active, setActive] = useState(() => isInPictureInPicture(video));

	useEffect(() => {
		const controller = new AbortController();
		video.addEventListener("enterpictureinpicture", () => setActive(true), { signal: controller.signal });
		video.addEventListener("leavepictureinpicture", () => setActive(false), { signal: controller.signal });
		return () => controller.abort();
	}, [video]);

	return active;
};

export default usePictureInPicture;
