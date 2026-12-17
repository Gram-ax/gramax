type TreeNode = unknown;

const getQuestionId = (node: TreeNode): string | undefined => {
	if (typeof node !== "object" || node === null) return undefined;
	if ("type" in node && (node.type === "question" || node.type === "Question") && "attrs" in node)
		return (node.attrs as { id?: string }).id;
	return undefined;
};

const getChildrenKey = (node: object): "content" | null =>
	"content" in node && Array.isArray(node.content) ? "content" : null;

const collectQuestions = (node: TreeNode, found: Map<string, TreeNode>) => {
	if (Array.isArray(node)) return node.forEach((child) => collectQuestions(child, found));
	const id = getQuestionId(node);
	if (id !== undefined) return void found.set(id, node);
	if (typeof node !== "object" || node === null) return;
	const key = getChildrenKey(node);
	if (key) (node[key] as TreeNode[]).forEach((child) => collectQuestions(child, found));
};

export const placeQuestions = <T>(tree: T, order: readonly string[]): T => {
	const questions = new Map<string, TreeNode>();
	collectQuestions(tree, questions);
	let slot = 0;

	const visit = (node: TreeNode): TreeNode => {
		if (Array.isArray(node)) {
			const next = node.map(visit);
			return next.every((child, index) => child === node[index]) ? node : next;
		}
		if (getQuestionId(node) !== undefined) return questions.get(order[slot++]) ?? node;
		if (typeof node !== "object" || node === null) return node;
		const key = getChildrenKey(node);
		if (!key) return node;
		const children = node[key] as TreeNode[];
		const next = visit(children);
		return next === children ? node : { ...node, [key]: next };
	};

	return visit(tree) as T;
};
