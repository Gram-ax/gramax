/** How the reader picks an answer, the same for every step of a scenario. */
export type ScenarioDisplay = "buttons" | "list";

export interface ScenarioChoice {
	to: string;
	text: string;
}

export interface StepAttrs {
	id: string;
	title: string;
	choices: ScenarioChoice[];
}
