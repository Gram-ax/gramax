// Стили и шрифт иконок bpmn-js: без них у моделера нет ни палитры, ни контекстного меню.
import "bpmn-js/dist/assets/bpmn-font/css/bpmn-embedded.css";
import "bpmn-js/dist/assets/bpmn-js.css";
import "bpmn-js/dist/assets/diagram-js.css";
// После стилей пакета — иначе переопределения проиграют.
import "@ext/markdown/elements/diagrams/diagrams/bpmn/bpmn-modeler-theme.css";
import DiagramError from "@ext/markdown/elements/diagrams/component/DiagramError";
import { classifyBpmnError } from "@ext/markdown/elements/diagrams/diagrams/bpmn/bpmnRenderError";
import { reportDiagramError, toAuthorFacingError } from "@ext/markdown/elements/diagrams/logic/diagramErrors";
import Theme from "@ext/Theme/Theme";
import { useTheme } from "@ext/Theme/useTheme";
import BpmnModeler from "bpmn-js/lib/Modeler";
import { useEffect, useRef, useState } from "react";

export interface BpmnModelerInstance {
	importXML: (xml: string) => Promise<unknown>;
	saveXML: (options?: { format?: boolean }) => Promise<{ xml: string }>;
	getDefinitions: () => { set: (name: string, value: string) => void };
	on: (event: string, callback: () => void) => void;
	// biome-ignore lint/suspicious/noExplicitAny: у каждого модуля bpmn-js свой интерфейс
	get: (name: string) => any;
	destroy: () => void;
}

// bpmn-js draws dark: on the dark glass its lines and labels vanish. These colours only paint, they are not written to the .bpmn file.
const DARK_RENDERER_COLORS = {
	defaultStrokeColor: "#e4e4e7",
	defaultFillColor: "#18181b",
	defaultLabelColor: "#e4e4e7",
};

interface BpmnModelerCanvasProps {
	xml: string;
	onReady: (modeler: BpmnModelerInstance) => void;
	onChange: () => void;
}

const BpmnModelerCanvas = ({ xml, onReady, onChange }: BpmnModelerCanvasProps) => {
	const containerRef = useRef<HTMLDivElement>(null);
	const [error, setError] = useState<Error>(null);
	const theme = useTheme();

	// biome-ignore lint/correctness/useExhaustiveDependencies: моделер поднимается один раз на схему
	useEffect(() => {
		let cancelled = false;
		let modeler: BpmnModelerInstance = null;

		const mount = async () => {
			if (!containerRef.current) return;
			modeler = new BpmnModeler({
				container: containerRef.current,
				bpmnRenderer: theme === Theme.dark ? DARK_RENDERER_COLORS : undefined,
			}) as unknown as BpmnModelerInstance;
			try {
				await modeler.importXML(xml);
			} catch (error) {
				throw classifyBpmnError(error);
			}
			if (cancelled) return;
			modeler.get("canvas").zoom("fit-viewport", "auto");
			modeler.on("commandStack.changed", onChange);
			onReady(modeler);
		};

		mount().catch((mountError: Error) => {
			reportDiagramError(mountError, { type: "Bpmn", phase: "editor-mount" });
			if (!cancelled) setError(toAuthorFacingError(mountError));
		});

		return () => {
			cancelled = true;
			modeler?.destroy();
		};
	}, [xml]);

	if (error) return <DiagramError diagramName="BPMN" error={error} />;

	return <div className="h-full w-full" ref={containerRef} />;
};

export default BpmnModelerCanvas;
