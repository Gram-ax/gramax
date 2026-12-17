import Path from "@core/FileProvider/Path/Path";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import { PropertyTypes, SystemProperties } from "@ext/properties/models";
import User from "@ext/security/logic/User/User";
import { agentConfig } from "../core/agentConfig";
import { type AgentEvent, findCatalogSnapshot, findLastSeenCatalog } from "../core/events";
import { CatalogItemLookup } from "../mcp/utils/catalogPaths";
import {
	buildCatalogSnapshot,
	buildCatalogsListSnapshot,
	formatMessageDate,
	getAttachmentsDescription,
	getCatalogPropertiesDescription,
	getCatalogSwitchDescription,
	getForcedSkillDescription,
	getOpenCatalogItemDescription,
	getSecretsDescription,
	getSystemPrompt,
	getUserMessage,
} from ".";
import { AGENT_PROMPT_MAP } from "./agentPromptMap";
import type { AgentSkill } from "./skills/skill";
import { SKILL_PROMPT_MAP } from "./skills/skillPromptMap";
import { systemSkills } from "./skills/system-skills";

jest.mock("../core/agentMode", () => ({ getAgentMode: () => "full" }));
jest.spyOn(CatalogItemLookup, "canRead").mockReturnValue(true);
jest.spyOn(CatalogItemLookup, "getReadableCatalog").mockImplementation(
	async (app, ctx, name) => (await app.wm.current().getCatalog(name, ctx)) ?? null,
);

const createApp = (skills: AgentSkill[], secrets: Record<string, string> = {}) =>
	({
		agentManager: {
			secrets: {
				refs: () => secrets,
			},
		},
		wm: {
			current: () => ({
				getCatalog: async () => ({
					name: "docs",
					props: { title: "Docs", description: "Product docs" },
					getRootCategory: () => rootCategory,
					getItemRefPath: (path: Path) => new Path("docs").join(path),
					findItemByItemPath: (path: Path) =>
						path.value === "docs/section/a.md"
							? {
									ref: { path: new Path("docs/section/a.md") },
									logicPath: "docs/section/a",
									getTitle: () => "Title",
									parent: sectionCategory,
								}
							: path.value === "docs/b.md"
								? {
										ref: { path: new Path("docs/b.md") },
										logicPath: "docs/b",
										getTitle: () => "Root article",
										parent: rootCategory,
									}
								: null,
					getRootCategoryRef: () => ({ path: new Path("doc-root.yml") }),
					getRepositoryRelativePath: () => new Path("section/a.md"),
					customProviders: {
						agentResourcesProvider: {
							getSkills: async () => skills,
							getSkillByItemPath: async (_app, _ctx, _commands, itemPath: string) =>
								skills.find((skill) => skill.itemPath === itemPath) ?? null,
							getSkillByName: async (_app, _ctx, _commands, skillName: string) =>
								skills.find((skill) => skill.name === skillName) ?? null,
							getSkillArticleByItemPath: async () => null,
							getSystemPrompt: async () => null,
						},
					},
				}),
			}),
		},
	}) as never;

const rootCategory = {
	type: ItemType.category,
	items: [],
	ref: { path: new Path("doc-root.yml") },
	getTitle: () => "Docs",
};
const sectionCategory = { getTitle: () => "Section", parent: rootCategory };

describe("prompts/index", () => {
	test("fragment links point to the containing article unless the user explicitly asks otherwise", () => {
		const fragmentRules = AGENT_PROMPT_MAP.system.split("## Фрагменты")[1].split("## Оформление")[0];

		expect(fragmentRules).toContain("В чате по умолчанию ссылайся на статью, в которой находится фрагмент");
		expect(fragmentRules).toContain("Ссылку на адрес фрагмента из href давай только по явной просьбе пользователя");
	});

	test("getSecretsDescription lists available secret placeholders", () => {
		expect(getSecretsDescription()).toContain(AGENT_PROMPT_MAP.secretsPreamble);
		expect(getSecretsDescription()).toContain("—");
		expect(getSecretsDescription(["API_KEY.token"])).toContain(`\`\${API_KEY.token}\``);
		expect(getSecretsDescription(["gramax token jira.token"])).toContain(`\`\${gramax token jira.token}\``);
	});

	test("getSecretsDescription gives the keys-and-passwords settings link", () => {
		expect(getSecretsDescription()).toContain(`(${agentConfig.secretsSettingsHref})`);
	});

	test("getSecretsDescription outside tauri points to the desktop app instead of mail and calendar setup", () => {
		const text = getSecretsDescription();
		expect(text).toContain(AGENT_PROMPT_MAP.desktopSkillsUnavailable);
		expect(text).not.toContain(AGENT_PROMPT_MAP.desktopSkillsSetup);
	});

	test("mail and calendar skills are absent outside tauri", () => {
		const names = systemSkills.map((skill) => skill.name);
		expect(names).not.toContain("calendar");
		expect(names).not.toContain("mail");
	});

	test("fragments and encountered diagrams are mandatory reading context", () => {
		for (const prompt of [AGENT_PROMPT_MAP.system, AGENT_PROMPT_MAP.systemReadOnly]) {
			expect(prompt).toContain("полноценная часть статьи");
			expect(prompt).toContain("files");
			expect(prompt).toContain("read_document");
		}

		const diagrams = systemSkills.find((skill) => skill.name === "diagrams");
		expect(diagrams?.description).toContain("само запускает скилл");
		expect(diagrams?.description).toContain(".drawio.svg");
		expect(diagrams?.content).toContain("отдельным вызовом read_document");
		expect(diagrams?.content).toContain("не подменяй его соседней PNG-картинкой");
	});

	test("in tauri mail and calendar skills are listed and their setup is explained", () => {
		jest.isolateModules(() => {
			jest.doMock("@app/resolveModule/env", () => ({
				...jest.requireActual("@app/resolveModule/env"),
				getExecutingEnvironment: () => "tauri",
			}));
			const prompts: typeof import(".") = require(".");
			const skills: typeof import("./skills/system-skills") = require("./skills/system-skills");
			const text = prompts.getSecretsDescription();
			expect(text).toContain(AGENT_PROMPT_MAP.desktopSkillsSetup);
			expect(text).not.toContain(AGENT_PROMPT_MAP.desktopSkillsUnavailable);
			expect(skills.systemSkills.map((skill) => skill.name)).toEqual(
				expect.arrayContaining(["calendar", "mail"]),
			);
		});
	});

	test("in tauri mail and calendar setup is dropped once any login secret exists, whatever its name", () => {
		jest.isolateModules(() => {
			jest.doMock("@app/resolveModule/env", () => ({
				...jest.requireActual("@app/resolveModule/env"),
				getExecutingEnvironment: () => "tauri",
			}));
			const prompts: typeof import(".") = require(".");
			expect(prompts.getSecretsDescription(["YANDEX.login", "YANDEX.password", "YANDEX.url"])).not.toContain(
				AGENT_PROMPT_MAP.desktopSkillsSetup,
			);
			expect(prompts.getSecretsDescription(["GITLAB.token"])).toContain(AGENT_PROMPT_MAP.desktopSkillsSetup);
		});
	});

	test("mail and calendar skills address the secret by any name and take the date from the message context", () => {
		jest.isolateModules(() => {
			jest.doMock("@app/resolveModule/env", () => ({
				...jest.requireActual("@app/resolveModule/env"),
				getExecutingEnvironment: () => "tauri",
			}));
			const skills: typeof import("./skills/system-skills") = require("./skills/system-skills");
			for (const name of ["mail", "calendar"]) {
				const content = skills.systemSkills.find((skill) => skill.name === name)?.content ?? "";
				expect(content).not.toMatch(/Сегодня: \d{4}-\d{2}-\d{2}/);
				expect(content).not.toMatch(/\$\{(Mail|Calendar)\./);
				expect(content).toContain(AGENT_PROMPT_MAP.currentDateLabel);
				expect(content).not.toContain("один секрет может служить");
			}
		});
	});

	test("calendar skill discovers collections with PROPFIND instead of a provider path template", () => {
		jest.isolateModules(() => {
			jest.doMock("@app/resolveModule/env", () => ({
				...jest.requireActual("@app/resolveModule/env"),
				getExecutingEnvironment: () => "tauri",
			}));
			const skills: typeof import("./skills/system-skills") = require("./skills/system-skills");
			const content = skills.systemSkills.find((skill) => skill.name === "calendar")?.content ?? "";
			expect(content).toContain("current-user-principal");
			expect(content).toContain("calendar-home-set");
			expect(content).not.toContain("/calendars/");
		});
	});

	test("mail and calendar skills ask before borrowing the other service's secret and report every workaround", () => {
		jest.isolateModules(() => {
			jest.doMock("@app/resolveModule/env", () => ({
				...jest.requireActual("@app/resolveModule/env"),
				getExecutingEnvironment: () => "tauri",
			}));
			const skills: typeof import("./skills/system-skills") = require("./skills/system-skills");
			const content = (name: string) => skills.systemSkills.find((skill) => skill.name === name)?.content ?? "";
			expect(content("calendar")).toContain(
				"Нашёл секрет почты iCloud — можно взять его логин и пароль для календаря?",
			);
			expect(content("mail")).toContain(
				"Нашёл секрет календаря iCloud — можно взять его логин и пароль для почты?",
			);
			for (const name of ["mail", "calendar"]) {
				expect(content(name)).toContain(
					"Если сработало в обход секрета, в конце ответа обязательно напиши пользователю",
				);
			}
		});
	});

	test("calendar skill admits Google and Outlook are unsupported instead of blaming the user's settings", () => {
		jest.isolateModules(() => {
			jest.doMock("@app/resolveModule/env", () => ({
				...jest.requireActual("@app/resolveModule/env"),
				getExecutingEnvironment: () => "tauri",
			}));
			const skills: typeof import("./skills/system-skills") = require("./skills/system-skills");
			const content = skills.systemSkills.find((skill) => skill.name === "calendar")?.content ?? "";
			expect(content).toContain("Google Calendar и Outlook / Microsoft 365 мы не поддерживаем");
			expect(content).toContain("это ограничение Gramax, а не ошибка в настройках пользователя");
			expect(content).toContain("Не проси перепроверять логин, пароль или адрес");
		});
	});

	test("mail skill points iCloud and Yahoo boxes at hosts that exist", () => {
		jest.isolateModules(() => {
			jest.doMock("@app/resolveModule/env", () => ({
				...jest.requireActual("@app/resolveModule/env"),
				getExecutingEnvironment: () => "tauri",
			}));
			const skills: typeof import("./skills/system-skills") = require("./skills/system-skills");
			const content = skills.systemSkills.find((skill) => skill.name === "mail")?.content ?? "";
			expect(content).toContain("`mail.me.com`");
			expect(content).toContain("`mail.yahoo.com`");
			expect(content).toContain("Яндекс 360");
		});
	});

	test("getOpenCatalogItemDescription returns empty string for missing required fields", async () => {
		const app = createApp([]);
		await expect(getOpenCatalogItemDescription(app, {} as never)).resolves.toBe("");
		await expect(getOpenCatalogItemDescription(app, {} as never, "docs")).resolves.toBe("");
		await expect(getOpenCatalogItemDescription(app, {} as never, "docs", "")).resolves.toBe("");
	});

	test("getOpenCatalogItemDescription returns preamble with serialized context", async () => {
		const app = createApp([]);
		const fromGramax = await getOpenCatalogItemDescription(app, {} as never, "docs", "section/a.md");
		const fromAgent = await getOpenCatalogItemDescription(app, {} as never, "docs", "section/a");

		for (const text of [fromGramax, fromAgent]) {
			expect(text).toContain(AGENT_PROMPT_MAP.openItemPreamble);
			expect(text).toContain('"catalogName": "docs"');
			expect(text).toContain('"itemPath": "section/a"');
			expect(text).toContain('"title": "Title"');
			expect(JSON.parse(text.slice(text.indexOf("{"))).breadcrumbs).toEqual(["Section"]);
		}
	});

	test("getOpenCatalogItemDescription omits breadcrumbs for an article at the catalog root", async () => {
		const text = await getOpenCatalogItemDescription(createApp([]), {} as never, "docs", "b");
		expect(JSON.parse(text.slice(text.indexOf("{")))).not.toHaveProperty("breadcrumbs");
	});

	test("getCatalogPropertiesDescription lists user properties and skips system ones", () => {
		const text = getCatalogPropertiesDescription({
			filterProperty: "status",
			properties: [
				{
					id: "status",
					name: "\u0421\u0442\u0430\u0442\u0443\u0441",
					type: PropertyTypes.enum,
					style: "blue",
					values: ["draft", "ready"],
				},
				{
					id: "important",
					name: "\u0412\u0430\u0436\u043d\u043e\u0435",
					type: PropertyTypes.flag,
					style: "red",
				},
				{ id: SystemProperties.hierarchy, name: "hierarchy", type: PropertyTypes.many, style: "gray" },
			],
		} as never);

		expect(text).toContain(AGENT_PROMPT_MAP.catalogPropertiesPreamble);
		expect(text).toContain("- \u0421\u0442\u0430\u0442\u0443\u0441 (id: status, Enum): draft, ready");
		expect(text).toContain("- \u0412\u0430\u0436\u043d\u043e\u0435 (id: important, Flag)");
		expect(text).not.toContain(SystemProperties.hierarchy);
		expect(text).toContain(`${AGENT_PROMPT_MAP.catalogFilterPropertyLabel} \u0421\u0442\u0430\u0442\u0443\u0441.`);
	});

	test("getCatalogPropertiesDescription returns empty string when there are no user properties", () => {
		expect(getCatalogPropertiesDescription(undefined)).toBe("");
		expect(getCatalogPropertiesDescription({ properties: [] } as never)).toBe("");
		expect(
			getCatalogPropertiesDescription({
				properties: [
					{ id: SystemProperties.hierarchy, name: "hierarchy", type: PropertyTypes.many, style: "gray" },
				],
			} as never),
		).toBe("");
	});

	test("getSystemPrompt returns system text from map when catalog is missing", async () => {
		const app = {
			agentManager: { secrets: { refs: () => ({}) } },
			wm: {
				current: () => ({
					getCatalog: async () => null,
				}),
			},
		} as never;
		const text = await getSystemPrompt(app, {} as never, "docs");
		expect(text).toContain(AGENT_PROMPT_MAP.system);
		expect(text).toContain(AGENT_PROMPT_MAP.secretsPreamble);
	});

	test("getSystemPrompt returns override from catalog provider", async () => {
		const app = {
			agentManager: { secrets: { refs: () => ({}) } },
			wm: {
				current: () => ({
					getCatalog: async () => ({
						name: "docs",
						ctx: () => ({ name: "docs" }),
						getRootCategory: () => rootCategory,
						getRootCategoryRef: () => ({ path: new Path("doc-root.yml") }),
						props: {
							properties: [
								{
									id: "status",
									name: "\u0421\u0442\u0430\u0442\u0443\u0441",
									type: PropertyTypes.enum,
									style: "blue",
									values: ["draft"],
								},
							],
						},
						customProviders: {
							agentResourcesProvider: {
								getSkills: async () => [],
								getSystemPrompt: async () => "custom system prompt",
							},
						},
					}),
				}),
			},
		} as never;
		const text = await getSystemPrompt(app, {} as never, "docs");
		expect(text).toContain("custom system prompt");
		expect(text).not.toContain("## Оформление");
		expect(text).toContain(AGENT_PROMPT_MAP.catalogPropertiesPreamble);
	});

	test("getSystemPrompt joins system prompt, secrets and skills list", async () => {
		const catalogSkills = [
			{
				itemPath: "@skills/test-skill",
				catalogName: "docs",
				name: "test-skill",
				description: "Test description",
				content: "",
			},
		];
		const app = createApp(catalogSkills, { "Yandex.token": "x" });
		const snapshot = await buildCatalogSnapshot(app, {} as never, "docs");
		const text = await getSystemPrompt(app, {} as never, "docs", catalogSkills, false, snapshot);

		expect(text).toContain(AGENT_PROMPT_MAP.system);
		expect(text).toContain(AGENT_PROMPT_MAP.openCatalogPreamble);
		expect(text).toContain('"description": "Product docs"');
		expect(text).toContain('раздел "Docs"');
		expect(text).toContain("## Оформление");
		expect(text).not.toContain("Диаграммы Mermaid");
		expect(text).toContain(AGENT_PROMPT_MAP.currentDateHint);
		expect(text).toContain(AGENT_PROMPT_MAP.secretsPreamble);
		expect(text).toContain(`\${Yandex.token}`);
		expect(text).toContain(SKILL_PROMPT_MAP.skillsPreamble);
		expect(text).toContain(SKILL_PROMPT_MAP.systemSkillsPreamble);
		expect(text).toContain(SKILL_PROMPT_MAP.catalogSkillsPreamble);
		expect(text).toContain(systemSkills[0].itemPath);
		expect(text).toContain("@system/@skills/views");
		expect(text).toContain("@skills/test-skill");
	});

	test("getSystemPrompt adds browser preamble only when browser is allowed", async () => {
		const plain = await getSystemPrompt(createApp([]), {} as never, "docs");
		const withBrowser = await getSystemPrompt(createApp([]), {} as never, "docs", undefined, true);

		expect(plain).not.toContain(AGENT_PROMPT_MAP.browserPreamble);
		expect(withBrowser).toContain(AGENT_PROMPT_MAP.browserPreamble);
	});

	test("getForcedSkillDescription returns forced block with full skill content", () => {
		const catalogSkills = [
			{
				itemPath: "@skills/test-skill",
				catalogName: "docs",
				name: "test-skill",
				description: "Описание",
				content: "Полный контент",
			},
		];
		const text = getForcedSkillDescription("docs", "test-skill", catalogSkills);

		expect(text).toContain(SKILL_PROMPT_MAP.forcedSkillPreamble);
		expect(text).toContain("@skills/test-skill");
		expect(text).toContain("Описание");
		expect(text).toContain("Полный контент");
	});

	test("getForcedSkillDescription returns empty string for unknown skill", () => {
		expect(getForcedSkillDescription("docs", "missing-skill", [])).toBe("");
	});

	test("getUserMessage joins open context, attachments, skill, and user text", async () => {
		const event: Extract<AgentEvent, { type: "user_message" }> = {
			type: "user_message",
			turnId: "turn-1",
			ts: 1,
			content: "Проверь файл",
			browserAllowed: true,
			openCatalogName: "docs",
			openItemPath: "section/a.md",
			useSkill: "test-skill",
			attachments: [
				{
					originalFilename: "notes.txt",
					storagePath: "sessions/sess-1/attachments/notes.txt",
					size: 18,
					mime: "text/plain",
					handle: "a1",
				},
			],
		};
		const catalogSkills = [
			{
				itemPath: "@skills/test-skill",
				catalogName: "docs",
				name: "test-skill",
				description: "Описание",
				content: "Полный контент",
			},
		];
		const text = await getUserMessage(createApp(catalogSkills), {} as never, event, catalogSkills);

		expect(text).toContain(AGENT_PROMPT_MAP.openItemPreamble);
		expect(text).toContain(AGENT_PROMPT_MAP.attachmentsPreamble);
		expect(text).toContain(SKILL_PROMPT_MAP.forcedSkillPreamble);
		expect(text).toContain("Проверь файл");
		expect(text).toContain('"itemPath": "@attachments/a1"');
		expect(text).toContain('"originalFilename": "notes.txt"');
	});

	test("getAttachmentsDescription tells whether a voice message is already in the text", () => {
		const voice = (handle: string, transcriptInMessage: boolean) => ({
			originalFilename: "voice-message.webm",
			storagePath: `sessions/sess-1/files/${handle}/voice-message.webm`,
			size: 1,
			mime: "audio/webm",
			handle,
			voice: { transcript: transcriptInMessage ? "привет" : null, transcriptInMessage, peaks: [1], duration: 3 },
		});
		const notes = {
			originalFilename: "notes.txt",
			storagePath: "sessions/sess-1/files/a3/notes.txt",
			size: 1,
			mime: "text/plain",
			handle: "a3",
		};

		const items = JSON.parse(
			getAttachmentsDescription([voice("a1", true), voice("a2", false), notes])
				.split("\n")
				.slice(1)
				.join("\n"),
		);

		expect(items).toEqual([
			{
				itemPath: "@attachments/a1",
				originalFilename: "voice-message.webm",
				voiceMessage: true,
				transcriptInMessage: true,
			},
			{
				itemPath: "@attachments/a2",
				originalFilename: "voice-message.webm",
				voiceMessage: true,
				transcriptInMessage: false,
			},
			{ itemPath: "@attachments/a3", originalFilename: "notes.txt" },
		]);
	});

	test("getUserMessage includes quote description when present", async () => {
		const event: Extract<AgentEvent, { type: "user_message" }> = {
			type: "user_message",
			turnId: "turn-1",
			ts: 1,
			content: "что это значит?",
			quote: {
				catalogName: "docs",
				itemPath: "section/a.md",
				text: "выделенный фрагмент",
			},
		};
		const text = await getUserMessage(createApp([]), {} as never, event);

		expect(text).toContain(AGENT_PROMPT_MAP.quotedArticlePreamble);
		expect(text).toContain(AGENT_PROMPT_MAP.quotedFragmentLabel);
		expect(text).toContain("> выделенный фрагмент");
		expect(text).toContain("что это значит?");
	});

	test("getUserMessage returns only user text when no extras on the same day", async () => {
		const event: Extract<AgentEvent, { type: "user_message" }> = {
			type: "user_message",
			turnId: "turn-1",
			ts: 1,
			content: "hello",
		};
		await expect(getUserMessage(createApp([]), {} as never, event, undefined, event.ts)).resolves.toBe("hello");
	});

	describe("message date", () => {
		const message = (ts: number): Extract<AgentEvent, { type: "user_message" }> => ({
			type: "user_message",
			turnId: "turn-1",
			ts,
			content: "hello",
		});
		const dayStart = Date.parse("2026-10-15T12:00:00Z");
		const nextDay = dayStart + 24 * 60 * 60_000;

		afterEach(() => {
			jest.useRealTimers();
		});

		test("formatMessageDate uses the local day and offset, not the UTC day", () => {
			const afterMoscowMidnight = Date.parse("2026-10-15T22:30:00Z");
			expect(formatMessageDate(afterMoscowMidnight, "Europe/Moscow")).toBe(
				`${AGENT_PROMPT_MAP.currentDateLabel} 2026-10-16, ${AGENT_PROMPT_MAP.timezoneLabel} UTC+03:00.`,
			);
			expect(formatMessageDate(afterMoscowMidnight, "America/New_York")).toBe(
				`${AGENT_PROMPT_MAP.currentDateLabel} 2026-10-15, ${AGENT_PROMPT_MAP.timezoneLabel} UTC-04:00.`,
			);
		});

		test.each(["th-TH", "fa-IR", "ar-EG", "fi"])("formatMessageDate ignores the %s system locale", (locale) => {
			const SystemDateTimeFormat = Intl.DateTimeFormat;
			const spy = jest
				.spyOn(Intl, "DateTimeFormat")
				.mockImplementation((locales, options) => new SystemDateTimeFormat(locales ?? locale, options));
			try {
				expect(formatMessageDate(Date.parse("2026-10-15T22:30:00Z"), "Europe/Moscow")).toBe(
					`${AGENT_PROMPT_MAP.currentDateLabel} 2026-10-16, ${AGENT_PROMPT_MAP.timezoneLabel} UTC+03:00.`,
				);
			} finally {
				spy.mockRestore();
			}
		});

		test("getUserMessage adds the date to the first message and when the day changes", async () => {
			const app = createApp([]);
			const first = await getUserMessage(app, {} as never, message(dayStart));
			const sameDay = await getUserMessage(app, {} as never, message(dayStart + 60_000), undefined, dayStart);
			const changedDay = await getUserMessage(app, {} as never, message(nextDay), undefined, dayStart);

			expect(first).toBe(`${formatMessageDate(dayStart)}\n\nhello`);
			expect(sameDay).toBe("hello");
			expect(changedDay).toBe(`${formatMessageDate(nextDay)}\n\nhello`);
		});

		test("getUserMessage takes the date from the message, not from the current time", async () => {
			jest.useFakeTimers().setSystemTime(Date.parse("2026-12-31T12:00:00Z"));
			const text = await getUserMessage(createApp([]), {} as never, message(dayStart));

			expect(text).toContain("2026-10-15");
			expect(text).not.toContain("2026-12-31");
		});
	});
});

describe("buildCatalogsListSnapshot", () => {
	test("lists the workspace catalogs for a chat started outside a catalog", async () => {
		const catalogs = [
			{ name: "guides", props: { title: "Guides" }, behavior: {} },
			{ name: "api", props: { title: "API", description: "Public API" }, behavior: {} },
			{ name: "kit", props: { title: "Kit", hidden: true }, behavior: {} },
		];
		const app = {
			agentManager: { secrets: { refs: () => ({}) } },
			wm: { current: () => ({ getAllCatalogs: () => new Map(catalogs.map((c) => [c.name, c])) }) },
		} as never;
		const snapshot = buildCatalogsListSnapshot(app, { user: new User() } as never);
		const text = await getSystemPrompt(app, {} as never, undefined, undefined, false, snapshot);

		expect(text).toContain(AGENT_PROMPT_MAP.catalogsListPreamble);
		expect(text).not.toContain(AGENT_PROMPT_MAP.openCatalogPreamble);
		expect(snapshot).toContain(
			JSON.stringify(
				[
					{ name: "api", title: "API", description: "Public API" },
					{ name: "guides", title: "Guides" },
				],
				null,
				2,
			),
		);
	});
});

describe("findCatalogSnapshot", () => {
	const snapshot = (catalogName: string, content: string): AgentEvent => ({
		type: "catalog_snapshot",
		turnId: "t",
		ts: 1,
		catalogName,
		content,
	});
	const compacted: AgentEvent = { type: "context_compacted", turnId: "t", ts: 2, summary: "", tailUserMessages: [] };

	test("takes the latest snapshot", () => {
		expect(findCatalogSnapshot([snapshot("docs", "old"), snapshot("docs", "new")])?.content).toBe("new");
	});

	test("ignores snapshots taken before the last compaction", () => {
		expect(findCatalogSnapshot([snapshot("docs", "old"), compacted])).toBeUndefined();
		expect(findCatalogSnapshot([snapshot("docs", "old"), compacted, snapshot("docs", "fresh")])?.content).toBe(
			"fresh",
		);
	});
});

describe("getUserMessage", () => {
	test("uses the context frozen at send time instead of resolving the item again", async () => {
		const app = { wm: { current: () => ({ getCatalog: async () => null }) } } as never;
		const event: Extract<AgentEvent, { type: "user_message" }> = {
			type: "user_message",
			turnId: "t",
			ts: 1,
			content: "Привет",
			openCatalogName: "docs",
			openItemPath: "section/a",
			contextDescription: "frozen context",
		};
		expect(await getUserMessage(app, {} as never, event, undefined, event.ts)).toBe("frozen context\n\nПривет");
	});
});

describe("catalog switch", () => {
	const switchSkills = [
		{
			itemPath: "@skills/release",
			catalogName: "docs",
			name: "release",
			description: "Release notes",
			content: "Пиши релиз-ноты",
		},
	];

	test("describes the catalog the user moved to: navigation and its skills", async () => {
		const text = await getCatalogSwitchDescription(createApp(switchSkills), {} as never, {} as never, "docs");

		expect(text).toContain(AGENT_PROMPT_MAP.switchedCatalogPreamble);
		expect(text).not.toContain(AGENT_PROMPT_MAP.openCatalogPreamble);
		expect(text).toContain('"catalogName": "docs"');
		expect(text).toContain('раздел "Docs"');
		expect(text).toContain(SKILL_PROMPT_MAP.catalogSkillsPreamble);
		expect(text).toContain("docs/@skills/release: Release notes");
	});

	test("on the home page lists the workspace catalogs", async () => {
		const app = {
			wm: {
				current: () => ({
					getAllCatalogs: () => new Map([["api", { name: "api", props: { title: "API" }, behavior: {} }]]),
				}),
			},
		} as never;
		const text = await getCatalogSwitchDescription(app, { user: new User() } as never, {} as never, undefined);

		expect(text).toContain(AGENT_PROMPT_MAP.switchedHomePreamble);
		expect(text).toContain('"name": "api"');
	});

	test("getUserMessage puts the switch description before the open article", async () => {
		const event: Extract<AgentEvent, { type: "user_message" }> = {
			type: "user_message",
			turnId: "turn-1",
			ts: 1,
			content: "что в этом каталоге?",
			contextDescription: "open article",
			catalogSwitchDescription: "switched catalog",
		};
		const text = await getUserMessage(createApp([]), {} as never, event, undefined, event.ts);

		expect(text).toBe("switched catalog\n\nopen article\n\nчто в этом каталоге?");
	});

	test("findLastSeenCatalog takes the latest of the snapshot and the switches", () => {
		const message = (openCatalogName?: string, catalogSwitchDescription?: string): AgentEvent => ({
			type: "user_message",
			turnId: "t",
			ts: 1,
			content: "",
			openCatalogName,
			catalogSwitchDescription,
		});
		const snapshot: AgentEvent = { type: "catalog_snapshot", turnId: "t", ts: 1, catalogName: "docs", content: "" };

		expect(findLastSeenCatalog([message("docs")])).toBeUndefined();
		expect(findLastSeenCatalog([message("docs"), snapshot, message("api")])).toEqual({ catalogName: "docs" });
		expect(findLastSeenCatalog([snapshot, message(undefined, "home")])).toEqual({ catalogName: undefined });
		expect(findLastSeenCatalog([snapshot, message("api", "api"), message("api")])).toEqual({ catalogName: "api" });
	});
});
