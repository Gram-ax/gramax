type TreeNode = unknown;

const getQuestionId = (node: TreeNode): string | undefined => {
	if (typeof node !== "object" || node === null) return undefined;
	if ("$$mdtype" in node && "name" in node && node.name === "Question" && "attributes" in node)
		return (node.attributes as { id?: string }).id;
	if ("type" in node && node.type === "question" && "attrs" in node) return (node.attrs as { id?: string }).id;
	return undefined;
};

const getChildrenKey = (node: object): "children" | "content" | null => {
	if ("children" in node && Array.isArray(node.children)) return "children";
	if ("content" in node && Array.isArray(node.content)) return "content";
	return null;
};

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
