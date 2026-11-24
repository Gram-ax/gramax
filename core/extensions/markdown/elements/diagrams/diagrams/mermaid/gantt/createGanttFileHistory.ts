export type GanttHistoryStep = "undo" | "redo";

// Undo for a Gantt kept in a file: its writes bypass the editor's history. A text that differs from the last one
// written here was edited elsewhere, and the history no longer applies to it. The history moves only with a write
// that went through: a failed one leaves it where the file still is.
const createGanttFileHistory = () => {
	let undo: string[] = [];
	let redo: string[] = [];
	let last: string | undefined;

	return {
		canStep(direction: GanttHistoryStep) {
			return (direction === "undo" ? undo : redo).length > 0;
		},
		record(before: string, after: string) {
			if (last !== before) undo = [];
			undo.push(before);
			redo = [];
			last = after;
		},
		step(current: string, direction: GanttHistoryStep) {
			if (last !== current) {
				undo = [];
				redo = [];
				return undefined;
			}
			const [from, to] = direction === "undo" ? [undo, redo] : [redo, undo];
			const text = from.at(-1);
			if (text === undefined) return undefined;
			const commit = () => {
				from.pop();
				to.push(current);
				last = text;
			};
			return { text, commit };
		},
	};
};

export default createGanttFileHistory;
