const getVideoAttrs = (attrs: { [key: string]: string }) => {
	const path = attrs.path;

	return {
		title: attrs.title ?? null,
		path,
		// A legacy tag leaves a value it skips empty: `[video:./clip.mp4:::1280px:720px]`.
		scale: attrs.scale || null,
		width: attrs.width || null,
		height: attrs.height || null,
		cover: attrs.cover || null,
	};
};

export default getVideoAttrs;
