import en from "./locale.en";
import ru from "./locale.ru";

const TECHNOLOGY_NAMES = [
	"API",
	"BPMN",
	"Confluence",
	"CSS",
	"CSV",
	"DOCX",
	"Elasticsearch",
	"GIF",
	"Git",
	"Gitea",
	"GitHub",
	"GitLab",
	"GitVerse",
	"HTML",
	"HTTP",
	"HTTPS",
	"iOS",
	"JavaScript",
	"JPEG",
	"Jira",
	"JSON",
	"Keycloak",
	"LaTeX",
	"LFS",
	"Linux",
	"LLM",
	"macOS",
	"Markdown",
	"Mermaid",
	"OAuth",
	"OpenAI",
	"OpenAPI",
	"OpenID",
	"PDF",
	"PlantUML",
	"PNG",
	"SharePoint",
	"SSH",
	"SSO",
	"SVG",
	"Swagger",
	"TypeScript",
	"XML",
	"YAML",
	"YouTrack",
	"ZIP",
];

const NON_PROSE = [/<code>.*?<\/code>/gs, /<[^>]+>/g, /\S+:\/\/\S+/g, /\{\{?[^}]*\}\}?/g, /`[^`]*`/g];

const toProse = (text: string) => NON_PROSE.reduce((prose, pattern) => prose.replace(pattern, " "), text);

const collectStrings = (node: unknown, path: string, out: { path: string; text: string }[]) => {
	if (typeof node === "string") out.push({ path, text: node });
	else if (node && typeof node === "object")
		for (const [key, value] of Object.entries(node)) collectStrings(value, path ? `${path}.${key}` : key, out);
	return out;
};

const findMisspellings = (locale: object) =>
	collectStrings(locale, "", []).flatMap(({ path, text }) =>
		TECHNOLOGY_NAMES.flatMap((name) => {
			const spelling = new RegExp(`(?<![\\p{L}\\d_.\\-/@])${name.replace(".", "\\.")}(?![\\p{L}\\d_])`, "giu");
			return [...toProse(text).matchAll(spelling)]
				.map(([found]) => found)
				.filter((found) => found !== name)
				.map((found) => `${path}: "${found}" → "${name}"`);
		}),
	);

describe("Technology names in UI texts", () => {
	test.each([
		["ru", ru],
		["en", en],
	])("%s locale spells technology names as Wikipedia does", (_, locale) => {
		expect(findMisspellings(locale)).toEqual([]);
	});
});
