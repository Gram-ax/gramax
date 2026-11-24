const DEFAULT_COLUMN_AXIS = -16;

const diffColumnAxis = (editorDom: Element | null): number => {
	if (!editorDom) return DEFAULT_COLUMN_AXIS;
	const axis = Number.parseFloat(getComputedStyle(editorDom).getPropertyValue("--diff-column-axis"));
	return Number.isNaN(axis) ? DEFAULT_COLUMN_AXIS : axis;
};

export default diffColumnAxis;
