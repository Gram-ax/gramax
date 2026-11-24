import withMermaid from "../withMermaid";
import editGanttTask, { type GanttEdit } from "./editGanttTask";
import getGanttModel from "./getGanttModel";

// The model is read again from the code at the drop: the drawing may be older than the text it came from.
const applyGanttEdit = async (text: string, index: number, edit: GanttEdit) => {
	const model = await withMermaid((mermaid) => getGanttModel(mermaid, text));
	return model ? editGanttTask(text, model, index, edit) : text;
};

export default applyGanttEdit;
