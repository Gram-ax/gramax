import DiagramType from "@core/components/Diagram/DiagramType";
import { isSaltFence } from "@ext/markdown/elements/diagrams/diagrams/salt/isSaltSource";
import { getDiagramDescriptor } from "@ext/markdown/elements/diagrams/logic/diagramDescriptors";
import parseDiagramInfo from "@ext/markdown/elements/diagrams/logic/parseDiagramInfo";

const isFenceDiagramLang = (lang: string, content = ""): boolean => {
	const { name } = parseDiagramInfo(lang);
	if (isSaltFence(lang, content)) return true;
	if (!Object.hasOwn(DiagramType, name)) return false;
	return getDiagramDescriptor(DiagramType[name]).inlineFence;
};

export default isFenceDiagramLang;
