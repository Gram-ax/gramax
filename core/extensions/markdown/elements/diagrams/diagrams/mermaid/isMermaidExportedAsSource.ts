import { getExecutingEnvironment } from "@app/resolveModule/env";

// Mermaid draws only in a browser; server-side exports write its source instead.
const isMermaidExportedAsSource = () => {
	const environment = getExecutingEnvironment();
	return environment === "docportal" || environment === "cli";
};

export default isMermaidExportedAsSource;
