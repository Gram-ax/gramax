import type { IconCode } from "@components/Atoms/Icon/LucideIcon";
import DiagramType from "@core/components/Diagram/DiagramType";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import type { LastUsedDiagramType } from "@core-ui/stores/EditorStore";
import t from "@ext/localization/locale/translate";
import { startBpmn } from "../diagrams/bpmn/bpmnData";
import { startMermaid } from "../diagrams/mermaid/mermaidData";
import { startPlantUmlText } from "../diagrams/plantUml/plantUmlData";
import { startSalt } from "../diagrams/salt/saltData";

export interface DiagramDescriptor {
	/** File extension of a diagram kept next to the article; `null` for a kind that lives only in the article. */
	extension: string | null;
	template: string;
	icon: IconCode;
	label: () => string;
	/** What the kind is, for the ⓘ in its full-screen window, with the help page about it. */
	about?: () => { text: string; href: string };
	lastUsed: LastUsedDiagramType;
	editorModal: ModalToOpen;
	/** Исходник можно держать код-блоком в статье. Для BPMN нельзя: файл должен открываться в Camunda. */
	inlineFence: boolean;
}

const DIAGRAM_DESCRIPTORS: Record<DiagramType, DiagramDescriptor> = {
	[DiagramType.mermaid]: {
		extension: "mermaid",
		template: startMermaid,
		icon: "mermaid",
		label: () => t("diagram.names.mermaid"),
		lastUsed: "mermaid",
		editorModal: ModalToOpen.DiagramEditor,
		inlineFence: true,
	},
	[DiagramType["plant-uml"]]: {
		extension: "puml",
		template: startPlantUmlText,
		icon: "plant-uml",
		label: () => t("diagram.names.puml"),
		lastUsed: "plant-uml",
		editorModal: ModalToOpen.DiagramEditor,
		inlineFence: true,
	},
	[DiagramType.bpmn]: {
		extension: "bpmn",
		template: startBpmn,
		icon: "bpmn",
		label: () => t("diagram.names.bpmn"),
		about: () => ({ text: t("diagram.about.bpmn"), href: t("diagram.docs-url") }),
		lastUsed: "bpmn",
		editorModal: ModalToOpen.BpmnEditor,
		inlineFence: false,
	},
	[DiagramType.salt]: {
		extension: null,
		template: startSalt,
		icon: "app-window",
		label: () => t("diagram.names.salt"),
		lastUsed: "salt",
		editorModal: ModalToOpen.DiagramEditor,
		inlineFence: true,
	},
};

export const getDiagramDescriptor = (diagramName: DiagramType): DiagramDescriptor => DIAGRAM_DESCRIPTORS[diagramName];

export const getDiagramTypeByExtension = (extension: string | null): DiagramType | null => {
	if (!extension) return null;
	const normalized = extension.replace(/^\./, "").toLowerCase();
	const found = Object.entries(DIAGRAM_DESCRIPTORS).find(([, descriptor]) => descriptor.extension === normalized);
	return found ? (found[0] as DiagramType) : null;
};

export default DIAGRAM_DESCRIPTORS;
