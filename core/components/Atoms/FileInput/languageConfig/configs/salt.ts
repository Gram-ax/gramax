import type { LanguageConfigurator } from "@components/Atoms/FileInput/languageConfig/monacoLanguageConfig";
import type { languages } from "monaco-editor";

export const SALT_LANGUAGE = "salt";

/**
 * PlantUML Salt as Gramax draws it (`diagrams/salt/`): blocks with their modifiers, the cell separator, the elements
 * a cell turns into, Creole markup and HTML tags; and the words of a flow of Salt screens -- the activity diagram's
 * statements, `{{ }}` round a screen, arrows. Token names are the ones the stock themes color, so the light and
 * dark editors both paint them. Rules are tried in order at each position: the more specific goes first.
 */
export const saltTokenizer: languages.IMonarchLanguage = {
	defaultToken: "",
	tokenizer: {
		root: [
			[/^\s*@(?:startsalt|endsalt|startuml|enduml)\b.*$/, "keyword"],
			[
				/^\s*(?:else\s*if|end\s*if|end\s*while|end\s*switch|repeat\s+while|if|else|repeat|while|switch|case|start|stop|end|detach|kill|title|rectangle|card|frame|component|node|agent)\b/,
				"keyword",
			],
			[/:?\{\{|\}\};?/, "keyword"],
			[/\(\*\)/, "keyword"],
			[/-+(?:\[[^\]\n]*\])?(?:(?:up|down|left|right|u|d|l|r)-+)?>/, "delimiter"],
			[/^\s*skinparam\b.*$/, "keyword"],
			[/^\s*'.*$/, "comment"],
			[/^\s*(?:--|==|\.\.|~~)\s*$/, "keyword"],
			[/^\s*\++/, "keyword"],
			[/\{(?:SI?|[+#!\-T*/])*/, "keyword"],
			[/\}/, "keyword"],
			[/\^"[^"\n]*"/, "string"],
			[/\|/, "delimiter"],
			[/\[\s*[Xx]?\s*\]|\(\s*[Xx]?\s*\)/, "type"],
			[/\[[^[\]\n]+\]/, "type"],
			[/"[^"\n]*"/, "string"],
			[/\^(?:[^^\n|]*\^)+/, "string"],
			[/<&[\w-]+>/, "tag"],
			[/<img:[^>\n]*>/, "tag"],
			[/<\/?(?:color|back|size)(?::[^>\n]*)?>/, "tag"],
			[/<\/?[a-zA-Z][\w]*/, "tag", "@tag"],
			[/\*\*|__|""/, "keyword"],
			[/(?<!:)\/\//, "keyword"],
		],
		tag: [
			[/\s+/, ""],
			[/[\w-]+(?=\s*=)/, "attribute.name"],
			[/=/, "delimiter"],
			[/"[^"]*"|'[^']*'/, "attribute.value"],
			[/[\w-]+/, "attribute.name"],
			[/\/?>/, "tag", "@pop"],
		],
	},
};

export const configureSaltLanguage: LanguageConfigurator = (monaco) => {
	monaco.languages.register({ id: SALT_LANGUAGE, aliases: ["Salt"] });
	monaco.languages.setLanguageConfiguration(SALT_LANGUAGE, {
		comments: { lineComment: "'" },
		// Only blocks pair up: the brackets of a button belong to the button and are painted with it.
		brackets: [["{", "}"]],
	});
	monaco.languages.setMonarchTokensProvider(SALT_LANGUAGE, saltTokenizer);
};
