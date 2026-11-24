import { reportDiagramError } from "@ext/markdown/elements/diagrams/logic/diagramErrors";
import yaml from "js-yaml";
import type { Mermaid } from "mermaid";
import classifyMermaidError from "../mermaidRenderError";
import type { NativeDiagram, NativeDiagramSource } from "./NativeDiagram";

const FRONTMATTER = /^\s*---\s*\n([\s\S]*?)\n\s*---\s*(\n|$)/;

const getFrontmatterTitle = (text: string) => {
	const frontmatter = FRONTMATTER.exec(text)?.[1];
	if (!frontmatter) return undefined;
	const { title } = (yaml.load(frontmatter, { schema: yaml.JSON_SCHEMA }) ?? {}) as { title?: unknown };
	return title == null ? undefined : String(title);
};

// An engine that fails on code mermaid parsed leaves the diagram to mermaid instead of reporting the author's code.
const readModel = (engine: NativeDiagramReader, source: NativeDiagramSource) => {
	try {
		return engine.getModel(source);
	} catch (error) {
		reportDiagramError(classifyMermaidError(error), { type: "Mermaid", phase: `native-${engine.type}-model` });
		return null;
	}
};

// Call inside `withMermaid`: the diagram's database is shared and read right after the parse.
type NativeDiagramReader = Pick<NativeDiagram, "type" | "getModel">;

const readNativeDiagram = async <Reader extends NativeDiagramReader>(
	mermaid: Mermaid,
	text: string,
	engines: readonly Reader[],
) => {
	const { diagramType } = await mermaid.parse(text);
	const engine = engines.find((candidate) => candidate.type === diagramType);
	if (!engine) return null;

	const title = getFrontmatterTitle(text);
	const diagram = await mermaid.mermaidAPI.getDiagramFromText(text, { title });
	const model = readModel(engine, { diagram, text, title }) as ReturnType<Reader["getModel"]>;
	return model ? { engine, model } : null;
};

export default readNativeDiagram;
