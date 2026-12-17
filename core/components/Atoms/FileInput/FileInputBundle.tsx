import Editor, { loader } from "@monaco-editor/react";
import * as monaco from "monaco-editor";
import type FileInputType from "./FileInputProps";
import getMonacoWorker from "./getMonacoWorker";

import "monaco-editor/esm/vs/basic-languages/markdown/markdown";

self.MonacoEnvironment = {
	getWorker: getMonacoWorker,
};

// #020617 references to hsl(var(--secondary-bg))

// The editor is drawn on a transparent background, so the lines sticky scroll pins at the top would float over
// the code scrolling under them. They get the glass window's own colour (--glass-window), only opaque.
monaco.editor.defineTheme("new-vs-dark", {
	base: "vs-dark",
	inherit: true,
	rules: [],
	colors: {
		"editor.background": "#00000000",
		"editorStickyScroll.background": "#09090b",
		focusBorder: "#00000000",
	},
});

monaco.editor.defineTheme("new-vs-light", {
	base: "vs",
	inherit: true,
	// The stock teal #008080 stays just under 4.5:1 on the glass.
	rules: [{ token: "type", foreground: "006b6b" }],
	colors: {
		"editor.background": "#00000000",
		"editorStickyScroll.background": "#ffffff",
		focusBorder: "#00000000",
	},
});

monaco.editor.defineTheme("article-dark", {
	base: "vs-dark",
	inherit: true,
	rules: [],
	colors: {
		"editor.background": "#00000000",
		focusBorder: "#00000000",
	},
});

loader.config({ monaco });

loader.init();

const FileInputBundle: FileInputType = (props) => {
	return <Editor {...props} />;
};

export default FileInputBundle;
