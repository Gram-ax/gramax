import ElementGroups from "@ext/markdown/core/element/ElementGroups";

const diagramsSchema = {
	group: `${ElementGroups.block} ${ElementGroups.listItemContent} ${ElementGroups.galleryItem}`,
	draggable: true,
	attrs: {
		src: { default: null },
		title: { default: null },
		content: { default: null },
		diagramName: { default: null },
		/** The code block language when it differs from the kind: Salt written as `plantuml` stays `plantuml`. */
		language: { default: null },
		width: { default: null },
		height: { default: null },
	},
};

export default diagramsSchema;
