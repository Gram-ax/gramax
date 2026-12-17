import UnsavedChangesModal from "@components/UnsavedChangesModal";
import DiagramType from "@core/components/Diagram/DiagramType";
import Path from "@core/FileProvider/Path/Path";
import type { ResourceError } from "@core-ui/ContextServices/ResourceService/errors";
import { useGetResource } from "@core-ui/ContextServices/ResourceService/hooks/useGetResource";
import ResourceService from "@core-ui/ContextServices/ResourceService/ResourceService";
import useModalHistoryEntry from "@core-ui/hooks/useModalHistoryEntry";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import namedCause from "@ext/errorHandlers/logic/namedCause";
import t from "@ext/localization/locale/translate";
import DiagramError from "@ext/markdown/elements/diagrams/component/DiagramError";
import type { BpmnModelerInstance } from "@ext/markdown/elements/diagrams/diagrams/bpmn/BpmnModelerCanvas";
import getBpmnDiagram from "@ext/markdown/elements/diagrams/diagrams/bpmn/getBpmnDiagram";
import { getDiagramDescriptor } from "@ext/markdown/elements/diagrams/logic/diagramDescriptors";
import { reportDiagramError } from "@ext/markdown/elements/diagrams/logic/diagramErrors";
import getNaturalSize from "@ext/markdown/elements/diagrams/logic/getNaturalSize";
import type { Editor } from "@tiptap/core";
import { Button } from "@ui-kit/Button";
import { GlassModal } from "@ui-kit/GlassModal";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";

interface BpmnEditorProps {
	editor: Editor;
	src: string;
	onClose?: () => void;
}

/** bpmn-js пишет это в файл как автора последней правки. */
const EXPORTER = "Gramax";

// Моделер со стилями — 166 КБ gzip.
const LazyBpmnModelerCanvas = lazy(() => import("@ext/markdown/elements/diagrams/diagrams/bpmn/BpmnModelerCanvas"));

/** Escape не закрывает редактор: в моделере им отменяют ввод подписи и перетаскивание. */
const BpmnEditor = ({ editor, src, onClose }: BpmnEditorProps) => {
	const { setResource } = ResourceService.value;
	const modelerRef = useRef<BpmnModelerInstance>(null);
	const [hasChanges, setHasChanges] = useState(false);
	const [showWarning, setShowWarning] = useState(false);
	const [initialXml, setInitialXml] = useState<string>(null);
	const [loadError, setLoadError] = useState<Error>(null);

	const onResource = useCallback((buffer: Buffer, resourceError?: ResourceError) => {
		if (resourceError) {
			reportDiagramError(resourceError, { type: "Bpmn", phase: "editor-resource" });
			return setLoadError(resourceError);
		}
		// Перечитать файл после «Сохранить» значит сбросить масштаб, выделение и историю отмен.
		setInitialXml((loaded) => loaded ?? buffer.toString());
	}, []);

	useGetResource(onResource, src);

	const onReady = useCallback((modeler: BpmnModelerInstance) => {
		modelerRef.current = modeler;
	}, []);

	const onChange = useCallback(() => setHasChanges(true), []);

	const save = useCallback(async (): Promise<boolean> => {
		const modeler = modelerRef.current;
		if (!modeler) return false;

		modeler.getDefinitions().set("exporter", EXPORTER);
		const { xml } = await modeler.saveXML({ format: true });

		const saved = await setResource(src, xml, undefined, true);
		if (!saved) {
			ErrorConfirmService.notify(
				new DefaultError(
					t("diagram.error.save-failed"),
					namedCause("ResourceService.setResource", `the resource was not written: '${src}'`),
					{ titleTemplate: { key: "diagram.error.save-failed-title", values: {} } },
				),
			);
			return false;
		}

		setHasChanges(false);

		const { width, height } = getNaturalSize(await getBpmnDiagram(xml));
		if (width && height) {
			editor.commands.updateAttributes("diagrams", { width: `${width}px`, height: `${height}px` });
		}
		return true;
	}, [editor, setResource, src]);

	const exit = useCallback(() => onClose?.(), [onClose]);

	const saveAndExit = useCallback(async () => {
		if (await save()) exit();
	}, [save, exit]);

	const requestExit = useCallback(() => {
		if (hasChanges) return setShowWarning(true);
		exit();
	}, [hasChanges, exit]);

	// Пока редактор открыт, «Назад» выходит из него, а не из статьи.
	const { claim: claimHistoryEntry } = useModalHistoryEntry(requestExit);

	useEffect(() => claimHistoryEntry(), [claimHistoryEntry]);

	const stay = useCallback(() => {
		setShowWarning(false);
		claimHistoryEntry();
	}, [claimHistoryEntry]);

	const { icon, label, about } = getDiagramDescriptor(DiagramType.bpmn);

	return (
		<>
			<GlassModal
				about={about?.()}
				actions={
					<Button className="mx-1" disabled={!initialXml} onClick={save} size="xs">
						{t("save")}
					</Button>
				}
				dismissible={false}
				icon={icon}
				kind={label()}
				name={new Path(src).nameWithExtension}
				onClose={requestExit}
			>
				<div className="min-h-0 flex-1" data-modal-root>
					{loadError ? (
						<DiagramError diagramName="BPMN" error={loadError} />
					) : (
						<Suspense fallback={<div className="h-full w-full" />}>
							{initialXml === null ? (
								<div className="h-full w-full" />
							) : (
								<LazyBpmnModelerCanvas onChange={onChange} onReady={onReady} xml={initialXml} />
							)}
						</Suspense>
					)}
				</div>
			</GlassModal>
			{showWarning && (
				<UnsavedChangesModal isOpen={showWarning} onDontSave={exit} onOpenChange={stay} onSave={saveAndExit} />
			)}
		</>
	);
};

export default BpmnEditor;
