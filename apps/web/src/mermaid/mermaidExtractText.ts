import withMermaid from "@ext/markdown/elements/diagrams/diagrams/mermaid/withMermaid";
import { extractTextsSvg } from "@ext/serach/modulith/parsing/extractTextsSvg";

let initialized = false;

export async function mermaidExtractText(definition: string): Promise<string[]> {
	const svg = await withMermaid(async (mermaid) => {
		if (!initialized) {
			mermaid.initialize({ startOnLoad: false });
			initialized = true;
		}

		const diagramId = `modulith-mermaid-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
		const container = document.createElement("div");
		document.body.appendChild(container);
		try {
			return (await mermaid.render(diagramId, definition, container)).svg;
		} finally {
			container.remove();
		}
	});
	return extractTextsSvg(svg);
}
