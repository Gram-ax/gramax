import { md } from "@utils/utils";
import { readToolsFile, type ToolsFiles, writeToolsFiles } from "./toolsRepo";

/**
 * What the tools repository holds for the specs.
 *
 * A tool's id is its file name, or its folder name for an `_index.md`, which is how the feature finds
 * it (`<fragment id>` / `template:`). The `ws-` prefix keeps these ids apart from any fragment an
 * ordinary catalog could carry.
 */
export type Tool = { id: string; title: string; path: string; text?: string };

export const SKELETON: ToolsFiles = {
	".doc-root.yaml": "title: Общие материалы\n",
	"fragments/_index.md": "---\ntitle: Fragments\norder: 1\n---\n",
	"templates/_index.md": "---\ntitle: Templates\norder: 2\n---\n",
	"skills/_index.md": "---\ntitle: Skills\norder: 3\n---\n",
};

const article = (title: string, order: number, body = "") => `---\ntitle: ${title}\norder: ${order}\n---\n\n${body}`;

const LOGO = md`
	<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20" viewBox="0 0 40 20">
		<rect width="40" height="20" fill="#2f6fde"/>
	</svg>
`;

/**
 * A workspace skill is an article of the Skills group: its first paragraph says when the agent takes the
 * skill, the rest is the instruction the agent follows.
 */
export const SKILL = {
	description: "Use when writing or editing the text of the workspace documentation.",
	instruction:
		"Address the reader as a colleague. Headings carry no trailing period. Glossary terms stay as they are.",
};

/** Read by every spec and never changed by one. */
export const TOOLS = {
	legal: { id: "ws-legal", title: "Legal", path: "fragments/ws-legal/_index.md", text: "Legal section" },
	requisites: {
		id: "ws-requisites",
		title: "Requisites",
		path: "fragments/ws-legal/ws-requisites.md",
		text: "Requisites of the test company",
	},
	disclaimer: {
		id: "ws-disclaimer",
		title: "Disclaimer",
		path: "fragments/ws-legal/ws-disclaimer.md",
		text: "Disclaimer of the test company",
	},
	empty: { id: "ws-empty", title: "Empty fragment", path: "fragments/ws-empty.md" },
	shared: {
		id: "ws-shared",
		title: "Shared contacts",
		path: "fragments/ws-shared.md",
		text: "Shared contacts of the test company",
	},
	untitled: {
		id: "ws-untitled",
		title: "",
		path: "fragments/ws-untitled.md",
		text: "Text of a tool without a title",
	},
	instruction: {
		id: "ws-instruction",
		title: "Instruction article",
		path: "templates/ws-instruction.md",
		text: "Instruction template text",
	},
	skill: {
		id: "ws-skill-style",
		title: "House style",
		path: "skills/ws-skill-style.md",
		text: `${SKILL.description}\n\n${SKILL.instruction}`,
	},
	skillSection: {
		id: "ws-skill-releases",
		title: "Release skills",
		path: "skills/ws-skill-releases/_index.md",
		text: "Release skills section",
	},
	nestedSkill: {
		id: "ws-skill-release-note",
		title: "Release note",
		path: "skills/ws-skill-releases/ws-skill-release-note.md",
		text: "Use when asked for a release note.\n\nStart a release note with the version and its date.",
	},
	emptySkill: { id: "ws-skill-empty", title: "Empty skill", path: "skills/ws-skill-empty.md" },
} satisfies Record<string, Tool>;

export const REQUISITES_LOGO = "fragments/ws-legal/ws-logo.svg";

const SHARED_TOOLS: ToolsFiles = {
	[TOOLS.legal.path]: article(TOOLS.legal.title, 1, TOOLS.legal.text),
	[TOOLS.requisites.path]: article(TOOLS.requisites.title, 1, `${TOOLS.requisites.text}\n\n![Logo](./ws-logo.svg)\n`),
	[REQUISITES_LOGO]: LOGO,
	[TOOLS.disclaimer.path]: article(TOOLS.disclaimer.title, 2, `${TOOLS.disclaimer.text}\n`),
	[TOOLS.empty.path]: article(TOOLS.empty.title, 2),
	[TOOLS.shared.path]: article(TOOLS.shared.title, 3, `${TOOLS.shared.text}\n`),
	[TOOLS.untitled.path]: `---\norder: 4\n---\n\n${TOOLS.untitled.text}\n`,
	[TOOLS.instruction.path]: article(TOOLS.instruction.title, 1, `${TOOLS.instruction.text}\n`),
	[TOOLS.skill.path]: article(TOOLS.skill.title, 1, `${TOOLS.skill.text}\n`),
	[TOOLS.skillSection.path]: article(TOOLS.skillSection.title, 2, `${TOOLS.skillSection.text}\n`),
	[TOOLS.nestedSkill.path]: article(TOOLS.nestedSkill.title, 1, `${TOOLS.nestedSkill.text}\n`),
	[TOOLS.emptySkill.path]: article(TOOLS.emptySkill.title, 3),
};

/**
 * Tools one spec file owns, and changes: published over, renamed, moved. Each spec resets its own
 * before it starts, so a run that died halfway leaves nothing behind for the next one.
 */
export const ownedTool = (id: string, title: string, group: "fragments" | "templates", text: string): Tool => ({
	id,
	title,
	path: `${group}/${id}.md`,
	text,
});

export const toolFile = (tool: Tool, order = 10, text = tool.text ?? ""): ToolsFiles => ({
	[tool.path]: article(tool.title, order, text ? `${text}\n` : ""),
});

/**
 * The skeleton, when GES has not written it (a GES without the feature, or one that failed to reach
 * GitLab at start), and the shared tools. Idempotent: an up-to-date repository gets no commit.
 */
export const seedSharedTools = async (): Promise<void> => {
	const missingSkeleton: ToolsFiles = {};
	for (const [path, content] of Object.entries(SKELETON))
		if ((await readToolsFile(path)) === null) missingSkeleton[path] = content;

	await writeToolsFiles(missingSkeleton, "e2e: workspace tools skeleton");
	await writeToolsFiles(SHARED_TOOLS, "e2e: shared workspace tools");
};
