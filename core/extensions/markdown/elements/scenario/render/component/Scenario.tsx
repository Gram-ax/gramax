import { cn } from "@core-ui/utils/cn";
import { ArticleComponentResizer } from "@ext/article/Components/ArticleComponentResizer";
import t from "@ext/localization/locale/translate";
import { BlockFrame } from "@ext/markdown/core/element/BlockFrame";
import {
	chooseAnswer,
	goBack,
	type HistoryEntry,
	isJump,
	jumpToStep,
	openStep,
	type RunnerState,
	reconcileRunner,
	returnTo,
	startRunner,
} from "@ext/markdown/elements/scenario/logic/runner";
import type { ScenarioError } from "@ext/markdown/elements/scenario/logic/scenarioErrors";
import { getPrintOrder } from "@ext/markdown/elements/scenario/logic/scenarioGraph";
import normalizeStepAttrs, { normalizeDisplay } from "@ext/markdown/elements/scenario/model/normalizeStepAttrs";
import type { StepAttrs } from "@ext/markdown/elements/scenario/model/types";
import ScenarioColumns from "@ext/markdown/elements/scenario/render/component/ScenarioColumns";
import {
	ScenarioContext,
	type ScenarioContextValue,
} from "@ext/markdown/elements/scenario/render/component/ScenarioContext";
import ScenarioHeader from "@ext/markdown/elements/scenario/render/component/ScenarioHeader";
import ScenarioHistory from "@ext/markdown/elements/scenario/render/component/ScenarioHistory";
import ScenarioMap, { ScenarioPrintMap } from "@ext/markdown/elements/scenario/render/component/ScenarioMap";
import { scenarioChrome } from "@ext/markdown/elements/scenario/render/logic/scenarioChrome";
import useScenarioHotkeys from "@ext/markdown/elements/scenario/render/logic/useScenarioHotkeys";
import useStepAnchor from "@ext/markdown/elements/scenario/render/logic/useStepAnchor";
import { Button } from "@ui-kit/Button";
import {
	Children,
	isValidElement,
	type ReactElement,
	type ReactNode,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";

export interface ScenarioProps {
	children?: ReactNode;
	title?: string;
	/** How the reader picks an answer, in every step. */
	display?: string;
	/** The editor's input for the title, in place of the text. */
	titleSlot?: ReactNode;
	/** The editor selects the scenario on a press in its header. */
	onHeaderPress?: () => void;
	isPrint?: boolean;
	isEdit?: boolean;
	/** The editor knows its steps from the document; on the portal they come from the rendered children. */
	steps?: StepAttrs[];
	/** The editor keeps the runner outside the component, so the cursor can follow it. */
	runner?: RunnerState;
	onRunnerChange?: (state: RunnerState) => void;
	errors?: ScenarioError[];
	className?: string;
	/** The width of the block, set with the handle on its edge, as an image's. */
	scale?: string;
	/** The editor saves the width; without it the handle is not shown. */
	onScaleChange?: (scale: string | null) => void;
	selected?: boolean;
}

const stepElements = (children: ReactNode): ReactElement[] =>
	Children.toArray(children).filter((child): child is ReactElement => isValidElement(child));

const getFollowed = (history: HistoryEntry[], current: string): Set<string> => {
	const followed = new Set<string>();
	history.forEach((entry, index) => {
		if (isJump(entry)) return;
		followed.add(`${entry.stepId}→${history[index + 1]?.stepId ?? current}`);
	});
	return followed;
};

const Scenario = (props: ScenarioProps): ReactElement => {
	const { children, isPrint = false, isEdit = false, errors = [], className, title = "", titleSlot } = props;
	const steps = useMemo(
		() => props.steps ?? stepElements(children).map((element) => normalizeStepAttrs(element.props)),
		[props.steps, children],
	);
	const [ownRunner, setOwnRunner] = useState<RunnerState>(() => startRunner(steps));
	const runner = props.runner ?? ownRunner;
	const runnerRef = useRef(runner);
	runnerRef.current = runner;
	const onRunnerChange = props.onRunnerChange ?? setOwnRunner;
	const setRunner = useCallback(
		(update: (state: RunnerState) => RunnerState) => {
			const next = update(runnerRef.current);
			if (next !== runnerRef.current) onRunnerChange(next);
		},
		[onRunnerChange],
	);
	const [mapOpen, setMapOpen] = useState(false);
	const rootRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const reconciled = reconcileRunner(runnerRef.current, steps);
		if (reconciled !== runnerRef.current) onRunnerChange(reconciled);
	}, [steps, onRunnerChange]);

	const onChoose = useCallback(
		(stepId: string, choiceIndex: number) =>
			setRunner((state) => (state.current === stepId ? chooseAnswer(state, steps, choiceIndex) : state)),
		[setRunner, steps],
	);
	const onBack = useCallback(() => setRunner(goBack), [setRunner]);
	const onReturn = useCallback((position: number) => setRunner((state) => returnTo(state, position)), [setRunner]);
	const onJump = useCallback(
		(stepId: string) => setRunner((state) => jumpToStep(state, steps, stepId)),
		[setRunner, steps],
	);
	const onDigit = useCallback(
		(choiceIndex: number) => setRunner((state) => chooseAnswer(state, steps, choiceIndex)),
		[setRunner, steps],
	);
	const onOpenAnchor = useCallback((stepId: string) => setRunner(() => openStep(steps, stepId)), [setRunner, steps]);

	useScenarioHotkeys(rootRef, !isEdit && !isPrint, onDigit, onBack);
	useStepAnchor(rootRef, steps, onOpenAnchor);

	const context: ScenarioContextValue = useMemo(
		() => ({
			steps,
			current: runner.current,
			number: runner.history.length + 1,
			display: normalizeDisplay(props.display),
			isEdit,
			isPrint,
			errors,
			onChoose,
		}),
		[steps, runner.current, runner.history.length, props.display, isEdit, isPrint, errors, onChoose],
	);

	if (isPrint) {
		// By place, not by id: markdown can repeat an id or leave it out, and each step is still printed once.
		const elements = stepElements(children);
		const place = new Map(steps.map((step, index) => [step, index]));
		const ordered = getPrintOrder(steps)
			.map((step) => elements[place.get(step)])
			.filter(Boolean);
		return (
			<div className={cn("scenario", className)} data-component="scenario">
				<ScenarioHeader title={title} />
				<ScenarioPrintMap steps={steps} />
				<ScenarioContext.Provider value={context}>{ordered}</ScenarioContext.Provider>
			</div>
		);
	}

	const passed = new Set(runner.history.map((entry) => entry.stepId));
	// An answer that leads nowhere has its own dashed stub on the map; the step itself is marked for its own errors.
	const errorSteps = new Set(
		errors
			.filter((error) => error.choiceIndex === undefined)
			.map((error) => steps[error.stepIndex]?.id)
			.filter(Boolean),
	);

	return (
		<div className={cn("scenario my-4", className)} data-component="scenario" ref={rootRef}>
			<ArticleComponentResizer
				defaultScale="100%"
				disabled={!props.onScaleChange}
				onChange={props.onScaleChange}
				scale={props.scale}
				selected={props.selected}
			>
				<BlockFrame inset="md">
					<ScenarioContext.Provider value={context}>
						<ScenarioHeader onPress={props.onHeaderPress} title={title} titleSlot={titleSlot} />
						<ScenarioColumns
							map={
								<ScenarioMap
									current={runner.current}
									errorSteps={isEdit ? errorSteps : undefined}
									followed={getFollowed(runner.history, runner.current)}
									onOpen={onJump}
									passed={passed}
									showMissing={isEdit}
									steps={steps}
									title={title}
								/>
							}
							mapOpen={mapOpen}
							steps={
								<>
									<ScenarioHistory history={runner.history} onReturn={onReturn} steps={steps} />
									<div className="scenario-steps">{children}</div>
								</>
							}
						/>
						<Button
							className="mt-2 md:hidden"
							contentEditable={false}
							onClick={() => setMapOpen((open) => !open)}
							{...scenarioChrome}
							size="sm"
							variant="ghost"
						>
							{t("editor.scenario.map")}
						</Button>
					</ScenarioContext.Provider>
				</BlockFrame>
			</ArticleComponentResizer>
		</div>
	);
};

export default Scenario;
