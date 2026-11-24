import DiagramType from "@core/components/Diagram/DiagramType";
import { isSaltFence } from "@ext/markdown/elements/diagrams/diagrams/salt/isSaltSource";
import { parseScale } from "@ext/markdown/elements/diagrams/logic/getAttrs";
import parseDiagramInfo from "@ext/markdown/elements/diagrams/logic/parseDiagramInfo";

const getFencedDiagramAttrs = (language: string, content: string) => {
	const { name, attrs } = parseDiagramInfo(language);
	const salt = isSaltFence(language, content);
	return {
		content,
		diagramName: salt ? DiagramType.salt : DiagramType[name],
		...(salt && { language }),
		title: attrs.title,
		float: attrs.float,
		scale: parseScale(attrs.scale),
	};
};

export default getFencedDiagramAttrs;
