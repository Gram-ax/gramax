import t from "@ext/localization/locale/translate";
import { NodeViewContextableWrapper } from "@ext/markdown/core/element/NodeViewContextableWrapper";
import { useBlockToolbar } from "@ext/markdown/elements/article/edit/helpers/useBlockToolbar";
import DraftInput from "@ext/markdown/elements/scenario/edit/components/DraftInput";
import ScenarioActions from "@ext/markdown/elements/scenario/edit/components/ScenarioActions";
import { showRunner } from "@ext/markdown/elements/scenario/edit/logic/scenarioCommands";
import { getEditorRunner, getScenarioSteps } from "@ext/markdown/elements/scenario/edit/logic/scenarioRunnerPlugin";
import useEditorSnapshot from "@ext/markdown/elements/scenario/edit/logic/useEditorSnapshot";
import { type RunnerState, startRunner } from "@ext/markdown/elements/scenario/logic/runner";
import getScenarioErrors from "@ext/markdown/elements/scenario/logic/scenarioErrors";
import { normalizeDisplay } from "@ext/markdown/elements/scenario/model/normalizeStepAttrs";
import type { ScenarioDisplay } from "@ext/markdown/elements/scenario/model/types";
import Scenario from "@ext/markdown/elements/scenario/render/component/Scenario";
import useIsNodeSelected from "@ext/markdown/elementsUtils/useIsNodeSelected";
import { NodeSelection } from "@tiptap/pm/state";
import { NodeViewContent, type NodeViewProps } from "@tiptap/react";
import { type ReactElement, useCallback, useMemo } from "react";

const EditScenario = (props: NodeViewProps): ReactElement => {
	const { node, editor, getPos } = props;
	const steps = useMemo(() => getScenarioSteps(node), [node]);
	const errors = useMemo(() => getScenarioErrors(steps), [steps]);

	const runner = useEditorSnapshot(editor, () => {
		const pos = getPos();
		return typeof pos === "number" ? getEditorRunner(editor.state, pos, node) : startRunner(steps);
	});

	const onRunnerChange = useCallback(
		(next: RunnerState) => {
			const pos = getPos();
			if (typeof pos === "number") showRunner(editor, pos, next);
		},
		[editor, getPos],
	);

	const display = normalizeDisplay(node.attrs.display);
	const setDisplay = (value: ScenarioDisplay) => {
		const pos = getPos();
		if (typeof pos === "number") editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, "display", value));
	};
	// The scenario's own toolbar: the title is an input out of the editor's text, so a cursor there selects the block.
	useBlockToolbar(props, editor.isEditable && <ScenarioActions display={display} onDisplayChange={setDisplay} />);
	const selectScenario = () => {
		const pos = getPos();
		if (typeof pos !== "number") return;
		const { state } = editor;
		if (state.selection instanceof NodeSelection && state.selection.from === pos) return;
		editor.view.dispatch(state.tr.setSelection(NodeSelection.create(state.doc, pos)));
	};

	const selected = useIsNodeSelected(editor, getPos);
	const setScale = (scale: string | null) => {
		const pos = getPos();
		if (typeof pos === "number") editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, "scale", scale));
	};

	// An attribute step, not a new node: the block stays selected, and so does its toolbar, while the author types.
	const setTitle = (title: string) => {
		const pos = getPos();
		if (typeof pos === "number") editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, "title", title));
	};

	// The input is as wide as its text, so the step count follows the title as it does on the portal.
	const titleSlot = editor.isEditable ? (
		<span className="inline-grid min-w-0 max-w-full">
			<span
				aria-hidden
				className="invisible col-start-1 row-start-1 overflow-hidden whitespace-pre [font:inherit]"
			>
				{`${node.attrs.title || t("editor.scenario.scenario-title")} `}
			</span>
			<DraftInput
				className="scenario-title-input col-start-1 row-start-1 w-full min-w-0 bg-transparent text-primary-fg outline-hidden [font:inherit] placeholder:text-muted"
				onFocus={selectScenario}
				onValueChange={setTitle}
				placeholder={t("editor.scenario.scenario-title")}
				size={1}
				value={node.attrs.title ?? ""}
			/>
		</span>
	) : undefined;

	return (
		<NodeViewContextableWrapper props={props}>
			<Scenario
				display={display}
				errors={errors}
				isEdit
				onHeaderPress={
					editor.isEditable
						? () => {
								editor.view.focus();
								selectScenario();
							}
						: undefined
				}
				onRunnerChange={onRunnerChange}
				onScaleChange={editor.isEditable ? setScale : undefined}
				runner={runner}
				scale={node.attrs.scale ?? undefined}
				selected={selected}
				steps={steps}
				title={node.attrs.title ?? ""}
				titleSlot={titleSlot}
			>
				<NodeViewContent className="scenario-steps-content" />
			</Scenario>
		</NodeViewContextableWrapper>
	);
};

export default EditScenario;
