enum DiagramType {
	mermaid = "Mermaid",
	"plant-uml" = "Plant-uml",
	bpmn = "Bpmn",
	salt = "Salt",
}

/** Kinds Gramax also keeps in a file under a tag of their own (`<mermaid path=…/>`). Salt lives only as a code block. */
export const DIAGRAM_TAGS = Object.keys(DiagramType).filter((tag) => DiagramType[tag] !== DiagramType.salt);

export default DiagramType;
