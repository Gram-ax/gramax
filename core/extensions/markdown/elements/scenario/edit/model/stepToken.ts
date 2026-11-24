import { tokenAttrs } from "@ext/markdown/elements/scenario/edit/logic/scenarioTokensTransformer";
import normalizeStepAttrs from "@ext/markdown/elements/scenario/model/normalizeStepAttrs";

const stepToken = {
	block: "step",
	getAttrs: (tok) => normalizeStepAttrs(tokenAttrs(tok)),
};

export default stepToken;
