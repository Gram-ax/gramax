import { extractTextsSvg } from "@ext/serach/modulith/parsing/extractTextsSvg";

let initialized = false;

export const mermaidExtractText = async (definition: string): Promise<string[]> => {
	const mermaid = await import("mermaid");
	if (!initialized) {
		mermaid.default.initialize({ startOnLoad: false });
		initialized = true;
	}

	const diagramId = `modulith-mermaid-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
	const container = document.createElement("div");
	document.body.appendChild(container);

	try {
		const { svg } = await mermaid.default.render(diagramId, definition, container);
		return extractTextsSvg(svg);
	} finally {
		container.remove();
	}
};
