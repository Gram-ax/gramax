import t from "@ext/localization/locale/translate";
import { resolveToolbarContext } from "@ext/markdown/elements/article/edit/helpers/resolveToolbarContext";
import { useBlockToolbar } from "@ext/markdown/elements/article/edit/helpers/useBlockToolbar";
import DraftInput from "@ext/markdown/elements/scenario/edit/components/DraftInput";
import EditableChoices from "@ext/markdown/elements/scenario/edit/components/EditableChoices";
import StepActions from "@ext/markdown/elements/scenario/edit/components/StepActions";
import {
	createStepForChoice,
	deleteStep,
	followChoice,
	scenarioAt,
} from "@ext/markdown/elements/scenario/edit/logic/scenarioCommands";
import {
	findStepAround,
	getEditorRunner,
	getScenarioSteps,
} from "@ext/markdown/elements/scenario/edit/logic/scenarioRunnerPlugin";
import useEditorSnapshot from "@ext/markdown/elements/scenario/edit/logic/useEditorSnapshot";
import getScenarioErrors from "@ext/markdown/elements/scenario/logic/scenarioErrors";
import { sameTitle } from "@ext/markdown/elements/scenario/logic/stepId";
import normalizeStepAttrs, { normalizeDisplay } from "@ext/markdown/elements/scenario/model/normalizeStepAttrs";
import type { ScenarioChoice } from "@ext/markdown/elements/scenario/model/types";
import Step from "@ext/markdown/elements/scenario/render/component/Step";
import { Selection } from "@tiptap/pm/state";
import { NodeViewContent, type NodeViewProps, NodeViewWrapper } from "@tiptap/react";
import type { FocusEvent, ReactElement } from "react";

const scenarioPosOf = (props: NodeViewProps): number | null => {
	const pos = props.getPos();
	if (typeof pos !== "number") return null;
	const Pos = props.editor.state.doc.resolve(pos);
	return Pos.depth > 0 && Pos.parent.type.name === "scenario" ? Pos.before(Pos.depth) : null;
};

const EditStep = (props: NodeViewProps): ReactElement => {
	const { node, editor, getPos, updateAttributes } = props;
	const step = normalizeStepAttrs(node.attrs);

	const { steps, current, number, display, toolbarHere } = useEditorSnapshot(editor, () => {
		const scenarioPos = scenarioPosOf(props);
		const scenario = scenarioPos === null ? null : scenarioAt(editor, scenarioPos);
		const context = resolveToolbarContext(editor.state);
		const toolbarHere = editor.isEditable && context.kind === "container" && context.pos === getPos();
		if (!scenario)
			return { steps: [step], current: step.id, number: 1, display: normalizeDisplay(undefined), toolbarHere };
		const runner = getEditorRunner(editor.state, scenarioPos, scenario);
		return {
			steps: getScenarioSteps(scenario),
			current: runner.current,
			number: runner.history.length + 1,
			display: normalizeDisplay(scenario.attrs.display),
			toolbarHere,
		};
	});

	const titleTaken = steps.some((other) => other.id !== step.id && sameTitle(other.title, step.title));
	const stepIndex = steps.findIndex((other) => other.id === step.id);
	const stepWarnings = getScenarioErrors(steps).filter(
		(error) =>
			error.stepIndex === stepIndex && (error.code === "unreachable-step" || error.code === "duplicate-id"),
	);

	const setChoices = (choices: ScenarioChoice[]) => updateAttributes({ choices });

	const createStep = (choiceIndex: number, title: string) => {
		const pos = getPos();
		const tr = typeof pos === "number" ? createStepForChoice(editor.state, pos, choiceIndex, title) : null;
		if (!tr) return;
		editor.view.dispatch(tr);
		follow(choiceIndex);
	};

	const removeStep = () => {
		const pos = getPos();
		const tr = typeof pos === "number" ? deleteStep(editor.state, pos) : null;
		if (tr) editor.view.dispatch(tr);
	};

	useBlockToolbar(props, editor.isEditable && <StepActions onDelete={removeStep} />, { delete: false });

	// The title and the answers are inputs, out of the editor's text, and the editor's toolbar follows its own cursor. A
	// cursor in the title puts the editor's cursor into the step, so the step's toolbar shows as it does for its text. An
	// answer has a toolbar of its own: the editor's cursor leaves the scenario, so the step's toolbar does not stand over
	// it as well.
	// React brings focus events up from portals too, such as the search of the menu of steps: only the step's own inputs count.
	const moveEditorCursor = (event: FocusEvent) => {
		if (!(event.target instanceof HTMLInputElement) || !event.currentTarget.contains(event.target)) return;
		const pos = getPos();
		const scenarioPos = scenarioPosOf(props);
		if (typeof pos !== "number" || scenarioPos === null) return;
		const { state } = editor;
		const around = findStepAround(state.doc, state.selection.head);
		if (event.target.classList.contains("scenario-step-title")) {
			if (around?.stepPos !== pos)
				editor.view.dispatch(state.tr.setSelection(Selection.near(state.doc.resolve(pos + 1))));
		} else if (event.target.classList.contains("scenario-choice-text") && around?.scenarioPos === scenarioPos) {
			const scenarioEnd = scenarioPos + state.doc.nodeAt(scenarioPos).nodeSize;
			const outside =
				Selection.findFrom(state.doc.resolve(scenarioPos), -1, true) ??
				Selection.findFrom(state.doc.resolve(scenarioEnd), 1, true);
			if (outside) editor.view.dispatch(state.tr.setSelection(outside));
		}
	};

	const follow = (choiceIndex: number) => {
		const scenarioPos = scenarioPosOf(props);
		if (scenarioPos !== null) followChoice(editor, scenarioPos, step.id, choiceIndex);
	};

	const titleSlot = (
		<div contentEditable={false} suppressContentEditableWarning>
			<DraftInput
				className="scenario-step-title h-7 w-full bg-transparent text-lg font-semibold text-primary-fg outline-hidden placeholder:text-muted"
				data-qa="qa-scenario-step-title"
				onValueChange={(title) => updateAttributes({ title })}
				placeholder={t("editor.scenario.step-title")}
				value={step.title}
			/>
			{titleTaken && <div className="text-sm text-status-error">{t("editor.scenario.title-taken")}</div>}
			{stepWarnings.map((error) => (
				<div className="text-sm text-status-warning" data-qa="qa-scenario-step-warning" key={error.code}>
					{t(`editor.scenario.errors.${error.code}`)}
				</div>
			))}
		</div>
	);

	return (
		<NodeViewWrapper onFocus={moveEditorCursor}>
			<Step
				{...step}
				active={toolbarHere}
				choicesSlot={
					<EditableChoices
						display={display}
						onChange={setChoices}
						onCreateStep={createStep}
						onFollow={follow}
						step={step}
						steps={steps}
					/>
				}
				hidden={current !== step.id}
				number={number}
				titleSlot={titleSlot}
			>
				<NodeViewContent
					aria-label={t("editor.scenario.step-text")}
					className="scenario-step-body"
					role="group"
				/>
			</Step>
		</NodeViewWrapper>
	);
};

export default EditStep;
