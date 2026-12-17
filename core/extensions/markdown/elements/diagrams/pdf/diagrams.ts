import DiagramType from "@core/components/Diagram/DiagramType";
import { codeBlockHandler } from "@ext/markdown/elements/codeBlockLowlight/pdf/code";
import parseSaltFlow from "@ext/markdown/elements/diagrams/diagrams/salt/parseSaltFlow";
import type { NodeOptions, pdfRenderContext } from "@ext/pdfExport/parseNodesPDF";
import type { JSONContent } from "@tiptap/core";
import { bpmnHandler } from "../diagrams/bpmn/pdf/bpmn";
import { mermaidHandler } from "../diagrams/mermaid/pdf/mermaid";
import { plantUmlHandler } from "../diagrams/plantUml/pdf/plantUml";

const DIAGRAMS_LAYOUTS = {
	[DiagramType.mermaid]: mermaidHandler,
	[DiagramType["plant-uml"]]: plantUmlHandler,
	[DiagramType.bpmn]: bpmnHandler,
	// A mockup goes as its source; a flow of screens the diagram service draws, as any PlantUML diagram.
	[DiagramType.salt]: (node: JSONContent, context: pdfRenderContext, options?: NodeOptions) =>
		parseSaltFlow(node.attrs.content)
			? plantUmlHandler(node, context, options)
			: codeBlockHandler({ type: "code_block", content: [{ type: "text", text: node.attrs.content ?? "" }] }),
};

export const diagramsPdfLayout = async (node: JSONContent, context: pdfRenderContext, options?: NodeOptions) => {
	const layout = DIAGRAMS_LAYOUTS[node.attrs.diagramName as DiagramType];
	if (!layout) return;
	return await layout(node, context, options);
};
