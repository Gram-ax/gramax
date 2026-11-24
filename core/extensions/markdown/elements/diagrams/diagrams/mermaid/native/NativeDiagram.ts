import type { Mermaid } from "mermaid";

export type MermaidDiagram = Awaited<ReturnType<Mermaid["mermaidAPI"]["getDiagramFromText"]>>;

export interface NativeDiagramSource {
	/** Parsed once for every engine; its `db` holds what mermaid read. */
	diagram: MermaidDiagram;
	/** The code as written: settings in `%%{init}%%` or the frontmatter are seen only here. */
	text: string;
	/** The title from the frontmatter, which `getDiagramFromText` drops. */
	title?: string;
}

// A mermaid diagram type Gramax draws itself. `getModel` runs inside `withMermaid` and returns null for what it
// leaves to mermaid; `render` runs outside it.
export interface NativeDiagram<Model = unknown> {
	type: string;
	getModel(source: NativeDiagramSource): Model | null;
	render(model: Model, id: string): string | Promise<string>;
}
