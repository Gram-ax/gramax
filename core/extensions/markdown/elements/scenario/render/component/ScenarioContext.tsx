import type { ScenarioError } from "@ext/markdown/elements/scenario/logic/scenarioErrors";
import type { ScenarioDisplay, StepAttrs } from "@ext/markdown/elements/scenario/model/types";
import { createContext, useContext } from "react";

export interface ScenarioContextValue {
	steps: StepAttrs[];
	current: string;
	/** Where the step on view stands in the reader's path, counting from one. */
	number: number;
	display: ScenarioDisplay;
	isEdit: boolean;
	isPrint: boolean;
	errors: ScenarioError[];
	onChoose?: (stepId: string, choiceIndex: number) => void;
}

export const ScenarioContext = createContext<ScenarioContextValue>({
	steps: [],
	current: "",
	number: 1,
	display: "buttons",
	isEdit: false,
	isPrint: false,
	errors: [],
});

export const useScenarioContext = () => useContext(ScenarioContext);
