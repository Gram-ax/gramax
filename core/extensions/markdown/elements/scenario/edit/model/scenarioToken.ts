import { tokenAttrs } from "@ext/markdown/elements/scenario/edit/logic/scenarioTokensTransformer";
import { normalizeDisplay } from "@ext/markdown/elements/scenario/model/normalizeStepAttrs";

const scenarioToken = {
	block: "scenario",
	getAttrs: (tok) => {
		const { title, display } = tokenAttrs(tok);
		return { title: typeof title === "string" ? title : "", display: normalizeDisplay(display) };
	},
};

export default scenarioToken;
