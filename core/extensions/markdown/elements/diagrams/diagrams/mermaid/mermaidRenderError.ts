import t from "@ext/localization/locale/translate";
import { ExpectedDiagramError, isDiagramNetworkError } from "@ext/markdown/elements/diagrams/logic/diagramErrors";

// Mermaid reports these semantic input checks as plain Error, without the parser's `hash` fields.
const INPUT_DIAGNOSTICS = [
	/^(Parse error on line \d+|Lexical error on line \d+|Parsing failed:|Invalid date:|Text exceeds maxTextSize)/i,
	/^A same participant should only be defined in one Box:/,
	/^It is not possible to have actors with the same id,/,
	/^The (created|destroyed) participant .* does not have an associated (creating|destroying) message/,
	/^No such shape: /,
	/^Edge limit exceeded\./,
	/^There can be only one root\. No parent could be found/,
	/^The (service|group) (id )?\[[^\]]+\]( is already in use| cannot be placed within itself|'s parent (does not exist|is not a group))/,
	/^Invalid direction given for (left|right) hand side of edge /,
	/^The (left|right)-hand id \[[^\]]+\] (does not yet exist|is modified to traverse the group boundary)/,
	/^".*" has invalid value: -[\d.]+\. Negative values are not allowed in pie charts\./,
	/^Trying to create an existing branch\./,
	/^Cannot merge branch '.*' into itself\./,
	/^Incorrect usage of "cherryPick"\. Source commit id should exist and provided$/,
	/^Invalid operation: The specified parent commit is not an immediate parent of the cherry-picked commit\.$/,
	/^Incorrect usage of cherry-pick: If the source commit is a merge commit, an immediate parent commit must be specified\.$/,
];

const classifyMermaidError = (error: unknown): unknown => {
	if (isDiagramNetworkError(error))
		return new ExpectedDiagramError(t("diagram.error.no-internet"), error, {
			titleTemplate: { key: "diagram.error.load-failed", values: {} },
		});

	if (
		error instanceof Error &&
		(error.name === "UnknownDiagramError" ||
			error.name === "YAMLException" ||
			("hash" in error &&
				typeof error.hash === "object" &&
				error.hash !== null &&
				("token" in error.hash || "loc" in error.hash || "expected" in error.hash)) ||
			INPUT_DIAGNOSTICS.some((diagnostic) => diagnostic.test(error.message)))
	) {
		error.cause ??= error.message;
		return new ExpectedDiagramError(t("diagram.error.invalid-syntax"), error, {
			titleTemplate: { key: "diagram.error.invalid-syntax-title", values: {} },
		});
	}
	return error;
};

export default classifyMermaidError;
