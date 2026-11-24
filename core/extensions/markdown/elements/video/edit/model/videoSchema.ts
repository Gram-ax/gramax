import ElementGroups from "@ext/markdown/core/element/ElementGroups";

const videoSchema = {
	group: `${ElementGroups.block} ${ElementGroups.listItemContent} ${ElementGroups.galleryItem}`,
	draggable: true,
	attrs: {
		title: { default: null },
		path: { default: null },
		scale: { default: null },
		width: { default: null },
		height: { default: null },
		staticSrc: { default: null },
		cover: { default: null },
		coverSrc: { default: null },
	},
};

export default videoSchema;
