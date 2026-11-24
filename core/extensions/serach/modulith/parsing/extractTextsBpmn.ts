import resolveBackendModule from "@app/resolveModule/backend";

/** Подписи лежат в атрибутах `name`, поэтому рисовать схему для поиска не надо. */
export async function extractTextsBpmn(definition: string): Promise<string[]> {
	const source = definition.trim();
	if (!source) return [];

	const domParser = resolveBackendModule("getDOMParser")();
	const document = domParser.parseFromString(source, "text/xml");
	const root = document.documentElement ?? document;
	if (!root) return [];

	const texts: string[] = [];

	const walk = (node: Node) => {
		if (node.nodeType === 1) {
			const name = (node as Element).getAttribute?.("name")?.trim();
			if (name) texts.push(name);
		}
		for (let index = 0; index < node.childNodes.length; index += 1) walk(node.childNodes[index]);
	};

	walk(root);
	return texts;
}
