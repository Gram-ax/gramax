import { tokenAttrs } from "@ext/markdown/elements/scenario/edit/logic/scenarioTokensTransformer";
import { normalizeDisplay } from "@ext/markdown/elements/scenario/model/normalizeStepAttrs";

const scenarioToken = {
	block: "scenario",
	getAttrs: (tok) => {
		const { title, display, scale } = tokenAttrs(tok);
		return {
			title: typeof title === "string" ? title : "",
			display: normalizeDisplay(display),
			scale: typeof scale === "string" && scale ? scale : null,
		};
	},
};

export default scenarioToken;
