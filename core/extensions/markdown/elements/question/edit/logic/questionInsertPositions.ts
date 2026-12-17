import type { Node } from "@tiptap/pm/model";
import { editName } from "../../consts";

export interface QuestionInsertPosition {
	pos: number;
	key: string;
}

const afterKey = (id: string) => `question-insert-after-${id}`;

export const findQuestionInsertPositions = (doc: Node): QuestionInsertPosition[] => {
	const positions: QuestionInsertPosition[] = [];
	let previousId: string | null = null;
	let offset = 0;

	for (let i = 0; i < doc.childCount; i++) {
		const node = doc.child(i);
		const id: string | null = node.type.name === editName ? (node.attrs.id ?? `at-${offset}`) : null;
		if (id !== null) {
			positions.push({
				pos: offset,
				key: previousId === null ? `question-insert-before-${id}` : afterKey(previousId),
			});
		} else if (previousId !== null) {
			positions.push({ pos: offset, key: afterKey(previousId) });
		}
		previousId = id;
		offset += node.nodeSize;
	}

	if (previousId !== null) positions.push({ pos: offset, key: afterKey(previousId) });
	return positions;
};
