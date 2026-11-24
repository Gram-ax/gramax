import isSaltSource, { isSaltFence } from "./isSaltSource";
import parseSaltFlow, { type FlowItem, type FlowNode, type SaltFlow } from "./parseSaltFlow";
import saltText from "./saltText";

const nodesOf = (items: FlowItem[]): FlowNode[] =>
	items.flatMap((item) => (item.kind === "branch" ? item.arms.flatMap((arm) => nodesOf(arm.items)) : [item]));

/** A screen by its title or its first words, so an expectation reads like the flow. */
const nameOf = (node: FlowNode) => (node.kind === "step" ? node.text : (node.title ?? saltText(node.salt)[0]));

const outline = (items: FlowItem[]): unknown[] =>
	items.map((item) =>
		item.kind === "branch"
			? {
					...(item.question && { question: item.question }),
					arms: item.arms.map((arm) => ({
						label: arm.label,
						ends: arm.ends,
						items: outline(arm.items),
						...(arm.out && { out: arm.out }),
					})),
				}
			: `${item.via ? `(${item.via}) ` : ""}${nameOf(item)}`,
	);

const linksOf = (flow: SaltFlow) => {
	const names = new Map(nodesOf(flow.items).map((node) => [node.id, nameOf(node)]));
	return flow.links.map(({ from, to, label }) => `${names.get(from)} -> ${names.get(to)}: ${label}`);
};

const parsed = (source: string) => {
	const flow = parseSaltFlow(source);
	expect(flow).not.toBeNull();
	return flow;
};

// What agents wrote on 2026-10-08 when asked for an export flow, «screens are PlantUML Salt» as the only hint.
const SONNET = `@startuml
title Экспорт в PDF
start
:{{
salt
{+
<b>Статья «Начало работы»
.
[Экспорт в PDF]
}
}};
-> клик «Экспорт в PDF»;
:{{
salt
{+
<b>Экспорт в PDF
Каталог: | ^Документация^
.
[Отмена] | [Экспортировать]
}
}};
-> клик «Экспортировать»;
repeat
  :{{
salt
{+
<b>Сборка PDF
Собираем PDF из каталога «Документация»…
.
[Отмена]
}
}};
  if (Сборка успешна?) then (да)
    :{{
salt
{+
<b>Файл готов
Документация.pdf
.
[Закрыть] | [Скачать PDF]
}
}};
    stop
  else (нет)
    :{{
salt
{+
<b>Не удалось собрать PDF
Проверьте каталог и повторите попытку.
.
[Закрыть] | [Повторить]
}
}};
  endif
repeat while (Нажал «Повторить»?) is (да) not (нет, закрыл)
stop
@enduml`;

const OPUS = `@startuml
(*) --> "
{{
salt
{+
  <b>Статья каталога
  { [Редактировать] | [Экспорт в PDF] }
}
}}
" as article

article -right->[нажимает «Экспорт в PDF»] "
{{
salt
{+
  <b>Экспорт в PDF
  Каталог
  ^Документация продукта^
  { [Отмена] | [Экспортировать] }
}
}}
" as dialog

dialog -right->[Экспортировать] "
{{
salt
{+
  <b>Сборка PDF
  Обработано 24 из 48 статей
  { [Отмена] }
}
}}
" as progress

progress -right->[сборка завершена] "
{{
salt
{+
  <b><&circle-check> PDF готов
  { [Закрыть] | [Скачать] }
}
}}
" as done

progress -down->[ошибка сборки] "
{{
salt
{+
  <b><&warning> Не удалось собрать PDF
  { [Закрыть] | [Повторить] }
}
}}
" as failed

failed -up->[Повторить] progress
@enduml`;

const HAIKU = `@startuml Export to PDF Flow
skinparam backgroundColor #F5F5F5
skinparam rectangle {
  BackgroundColor #FFFFFF
  BorderColor #333333
}

rectangle "1. Нажимает «Экспорт в PDF»" as step1 {
  salt {
    {
      ^ [Экспорт в PDF]
    }
  }
}

rectangle "2. Диалог выбора каталога" as step2 {
  salt {
    {
      Выберите каталог
      [Экспортировать] | [Отмена]
    }
  }
}

rectangle "3. Прогресс сборки" as step3 {
  salt {
    {
      Сборка PDF в процессе...
    }
  }
}

rectangle "4a. Готовый файл" as step4a {
  salt {
    {
      PDF успешно создан
      [Открыть] | [Готово]
    }
  }
}

rectangle "4b. Ошибка экспорта" as step4b {
  salt {
    {
      Ошибка при экспорте
      [Повторить] | [Отмена]
    }
  }
}

step1 --> step2 : нажимает
step2 --> step3 : кликает «Экспортировать»
step3 --> step4a : успех
step3 --> step4b : ошибка
step4b --> step2 : кликает «Повторить»

@enduml`;

// Codex, the same day, asked for a catalog loading flow «in PlantUML Salt».
const CODEX_BOXES = `@startuml
left to right direction
skinparam shadowing false

rectangle " " as Card {
  salt
  {
    {+ Карточка каталога
      120 товаров · 24 МБ
      [ Загрузить ]
    }
  }
}

rectangle " " as Loading {
  salt
  {
    {+ Загрузка каталога
      Получение файлов…
    }
  }
}

rectangle " " as Opened {
  salt
  {
    {+ Открытый каталог
      Товар 1 | 1 200 ₽
    }
  }
}

rectangle " " as Error {
  salt
  {
    {+ Ошибка загрузки
      [ Повторить ]
    }
  }
}

Card --> Loading : Нажать «Загрузить»
Loading --> Opened : Загрузка завершена
Loading --> Error : Ошибка сети
Error --> Loading : Нажать «Повторить»
@enduml`;

const CODEX_CAPTIONS = `@startuml
skinparam shadowing false

:Карточка каталога
{{salt
{+
  <b>Каталог
  [Загрузить]
}
}};

-> Нажатие «Загрузить»;

:Загрузка каталога
{{salt
{+
  <b>Загрузка каталога
  Пожалуйста, подождите…
}
}};

if (Результат загрузки?) then (Успех)
  :Открытый каталог
  {{salt
  {+
    <b>Каталог товаров
  }
  }};
else (Ошибка)
  :Ошибка загрузки
  {{salt
  {+
    <b>Не удалось загрузить каталог
    [Закрыть]
  }
  }};
endif

@enduml`;

const EXPORT = `@startuml
:{{
salt
{+
  <b>Экспорт в PDF
  Каталог | ^Документация^
  [Отмена] | [<b>Экспортировать]
}
}};
-> Экспортировать;
:{{
salt
{+
  <b>Сборка
  [Отмена]
}
}};
if (Собралось?) then (да)
  :{{
  salt
  {+
    <b>Файл готов
  }
  }};
else (ошибка)
  :{{
  salt
  {+
    <b>Не удалось
  }
  }};
endif
@enduml`;

describe("A PlantUML diagram of Salt screens is read as a flow", () => {
	describe("in the activity diagram's current syntax", () => {
		test("screens one after another, labelled arrows, a question with two ways", () => {
			expect(outline(parsed(EXPORT).items)).toEqual([
				"Экспорт в PDF",
				"(Экспортировать) Сборка",
				{
					question: "Собралось?",
					arms: [
						{ label: "да", ends: false, items: ["Файл готов"] },
						{ label: "ошибка", ends: false, items: ["Не удалось"] },
					],
				},
			]);
		});

		test("start, stop, title and settings change nothing; repeat goes back to its first screen", () => {
			const flow = parsed(SONNET);
			expect(outline(flow.items)).toEqual([
				"Статья «Начало работы»",
				"(клик «Экспорт в PDF») Экспорт в PDF",
				"(клик «Экспортировать») Сборка PDF",
				{
					question: "Сборка успешна?",
					arms: [
						{ label: "да", ends: true, items: ["Файл готов"] },
						{ label: "нет", ends: false, items: ["Не удалось собрать PDF"] },
					],
				},
			]);
			expect(linksOf(flow)).toEqual(["Не удалось собрать PDF -> Сборка PDF: Нажал «Повторить»? · да"]);
		});

		test("words before {{ name the screen, as agents write it", () => {
			expect(outline(parsed(CODEX_CAPTIONS).items)).toEqual([
				"Карточка каталога",
				"(Нажатие «Загрузить») Загрузка каталога",
				{
					question: "Результат загрузки?",
					arms: [
						{ label: "Успех", ends: false, items: ["Открытый каталог"] },
						{ label: "Ошибка", ends: false, items: ["Ошибка загрузки"] },
					],
				},
			]);
		});

		test("ways that meet again go on as one", () => {
			const flow = parsed(`${EXPORT.replace("@enduml", "")}-> закрыть;\n:{{\nsalt\n{+ Каталог }\n}};\n@enduml`);
			expect(outline(flow.items).slice(2)).toEqual([
				expect.objectContaining({ question: "Собралось?" }),
				"(закрыть) Каталог",
			]);
		});

		test("elseif and switch give one fork with every way", () => {
			const screen = (name: string) => `:{{\nsalt\n{+ ${name} }\n}};`;
			const ifs = parsed(
				`${screen("Оплата")}\nif (Чем?) then (картой)\n${screen("Карта")}\nelseif (Чем?) then (счётом)\n${screen("Счёт")}\nelse (наличными)\n${screen("Касса")}\nendif`,
			);
			const cases = parsed(
				`${screen("Оплата")}\nswitch (Чем?)\ncase (картой)\n${screen("Карта")}\ncase (счётом)\n${screen("Счёт")}\nendswitch`,
			);
			expect(ifs.items[1]).toMatchObject({
				arms: [{ label: "картой" }, { label: "счётом" }, { label: "наличными" }],
			});
			expect(cases.items[1]).toMatchObject({
				question: "Чем?",
				arms: [{ label: "картой" }, { label: "счётом" }],
			});
		});

		test("a screen may end with }} and a ; on the line after it", () => {
			const flow = parsed(":Диалог\n{{\nsalt\n{+ Диалог }\n}}\n;\n-> Далее;\n:{{\nsalt\n{+ Готово }\n}}\n;");
			expect(outline(flow.items)).toEqual(["Диалог", "(Далее) Готово"]);
		});

		test("plain steps stand between screens", () => {
			const flow = parsed(":Пользователь открывает статью;\n:{{\nsalt\n{+ Статья }\n}};");
			expect(outline(flow.items)).toEqual(["Пользователь открывает статью", "Статья"]);
		});
	});

	describe("in the activity diagram's first syntax", () => {
		test("aliases, arrows with labels in brackets, an arrow back", () => {
			const flow = parsed(OPUS);
			expect(outline(flow.items)).toEqual([
				"Статья каталога",
				"(нажимает «Экспорт в PDF») Экспорт в PDF",
				"(Экспортировать) Сборка PDF",
				{
					arms: [
						{ label: "сборка завершена", ends: true, items: ["PDF готов"] },
						{ label: "ошибка сборки", ends: true, items: ["Не удалось собрать PDF"] },
					],
				},
			]);
			expect(linksOf(flow)).toEqual(["Не удалось собрать PDF -> Сборка PDF: Повторить"]);
		});
	});

	describe("as boxes with arrows", () => {
		test("named boxes, the arrow back to the dialog is a link", () => {
			const flow = parsed(HAIKU);
			expect(outline(flow.items)).toEqual([
				"1. Нажимает «Экспорт в PDF»",
				"(нажимает) 2. Диалог выбора каталога",
				"(кликает «Экспортировать») 3. Прогресс сборки",
				{
					arms: [
						{ label: "успех", ends: true, items: ["4a. Готовый файл"] },
						{ label: "ошибка", ends: true, items: ["4b. Ошибка экспорта"] },
					],
				},
			]);
			expect(linksOf(flow)).toEqual(["4b. Ошибка экспорта -> 2. Диалог выбора каталога: кликает «Повторить»"]);
		});

		test("a blank name is no name: the screen goes by its first words", () => {
			const flow = parsed(CODEX_BOXES);
			expect(outline(flow.items)).toEqual([
				"Карточка каталога",
				"(Нажать «Загрузить») Загрузка каталога",
				{
					arms: [
						{ label: "Загрузка завершена", ends: true, items: ["Открытый каталог"] },
						{ label: "Ошибка сети", ends: true, items: ["Ошибка загрузки"] },
					],
				},
			]);
			expect(linksOf(flow)).toEqual(["Ошибка загрузки -> Загрузка каталога: Нажать «Повторить»"]);
		});

		test("ways that meet at one box go on below the fork", () => {
			const box = (id: string) => `rectangle ${id} {\n  salt\n  {+ ${id} }\n}`;
			const flow = parsed(
				[
					box("Старт"),
					box("А"),
					box("Б"),
					box("Конец"),
					"Старт --> А : да",
					"Старт --> Б : нет",
					"А --> Конец",
					"Б --> Конец",
				].join("\n"),
			);
			expect(outline(flow.items)).toEqual([
				"Старт",
				{
					arms: [
						{ label: "да", ends: false, items: ["А"] },
						{ label: "нет", ends: false, items: ["Б"] },
					],
				},
				"Конец",
			]);
		});
	});

	test("the three ways of writing one flow give the same screens and arrows", () => {
		const screen = (name: string) => `{{\nsalt\n{+ ${name} }\n}}`;
		const activity = `:${screen("Диалог")};\n-> Экспортировать;\n:${screen("Сборка")};\n-> готово;\n:${screen("Файл")};`;
		const legacy = `(*) --> "${screen("Диалог")}" as d\nd -->[Экспортировать] "${screen("Сборка")}" as s\ns -->[готово] "${screen("Файл")}" as f`;
		const boxes = `rectangle "${screen("Диалог")}" as d\nrectangle "${screen("Сборка")}" as s\nrectangle "${screen("Файл")}" as f\nd --> s : Экспортировать\ns --> f : готово`;
		const expected = ["Диалог", "(Экспортировать) Сборка", "(готово) Файл"];
		for (const source of [activity, legacy, boxes]) expect(outline(parsed(source).items)).toEqual(expected);
	});
});

describe("What a flow is read as, in the cases the first version got wrong", () => {
	const screen = (name: string, rows: string[] = []) =>
		[":{{", "salt", "{+", `  <b>${name}`, ...rows.map((row) => `  ${row}`), "}", "}};"].join("\n");
	const box = (id: string) => `rectangle ${id} {\n  salt\n  {+ ${id} }\n}`;
	const boxes = (ids: string[], arrows: string[]) => parsed([...ids.map(box), ...arrows].join("\n"));

	test("rows of a screen are the screen's, whatever word they start with", () => {
		const rows = [
			'"Иван            "',
			'Title | "Введение"',
			"Header",
			"Caption | подпись",
			"Legend",
			"card number | 1234",
		];
		const flow = parsed(`${screen("Анкета", rows)}\n-> Далее;\n${screen("Готово")}`);
		const [form] = nodesOf(flow.items);
		expect(form.kind === "screen" && form.salt.split("\n").map((row) => row.trim())).toEqual(
			expect.arrayContaining(rows),
		);
		expect(outline(flow.items)).toEqual(["Анкета", "(Далее) Готово"]);
	});

	test("an elseif keeps its own question, next to its label", () => {
		const flow = parsed(
			`${screen("Оплата")}\nif (Картой?) then (да)\n${screen("Карта")}\nelseif (Счётом?) then (да)\n${screen("Счёт")}\nelse (иначе)\n${screen("Касса")}\nendif`,
		);
		expect(flow.items[1]).toMatchObject({
			question: "Картой?",
			arms: [{ label: "да" }, { label: "Счётом? · да" }, { label: "иначе" }],
		});
		const search = saltText(
			`${screen("Оплата")}\nif (Картой?) then (да)\n${screen("Карта")}\nelseif (Счётом?) then (да)\n${screen("Счёт")}\nendif`,
		);
		expect(search.join(" ")).toContain("Счётом?");
	});

	test("an if without else has a way past it", () => {
		const flow = parsed(
			`${screen("Форма")}\nif (Есть ошибки?) then (да)\n${screen("Ошибки")}\nendif\n${screen("Готово")}`,
		);
		expect(outline(flow.items)).toEqual([
			"Форма",
			{
				question: "Есть ошибки?",
				arms: [
					{ label: "да", ends: false, items: ["Ошибки"] },
					{ label: undefined, ends: false, items: [] },
				],
			},
			"Готово",
		]);
	});

	test("an activity ends with any of PlantUML's endings, a stereotype after it", () => {
		const flow = parsed(`:Отправка|\n${screen("Готово")}\n:Ввод; <<input>>\n${screen("Ещё")}`);
		expect(outline(flow.items)).toEqual(["Отправка", "Готово", "Ввод", "Ещё"]);
	});

	test("what comes after a stop is not led to by an arrow", () => {
		const flow = parsed(`${screen("Один")}\nstop\n${screen("Два")}`);
		expect(flow.items[1]).toMatchObject({ cut: true });
		expect(flow.items[0]).not.toHaveProperty("cut");
	});

	test("two ways that both lead to two outcomes: one branch, the second way's arrows go beside", () => {
		const flow = boxes(
			["Оплата", "Карта", "Счёт", "Успех", "Отказ"],
			[
				"Оплата --> Карта",
				"Оплата --> Счёт",
				"Карта --> Успех : да",
				"Карта --> Отказ : нет",
				"Счёт --> Успех : да",
				"Счёт --> Отказ : нет",
			],
		);
		// Every arrow is drawn once, with its label: in the column, on the way to where the ways meet, or beside.
		expect(outline(flow.items)).toEqual([
			"Оплата",
			{
				arms: [
					{
						label: undefined,
						ends: false,
						items: [
							"Карта",
							{
								arms: [
									{ label: "да", ends: true, items: ["Успех"] },
									{ label: "нет", ends: false, items: [] },
								],
							},
						],
					},
					{ label: undefined, ends: false, items: ["Счёт"], out: "нет" },
				],
			},
			"Отказ",
		]);
		expect(linksOf(flow)).toEqual(["Счёт -> Успех: да"]);
	});

	test("a way that skips ahead does not pull the screen it skips to into its own column", () => {
		const flow = boxes(
			["А", "Б", "В", "Г"],
			["А --> Б : прямо", "А --> В : через", "В --> Б", "Б --> Г", "В --> Г : сразу"],
		);
		expect(outline(flow.items)).toEqual([
			"А",
			{
				arms: [
					{ label: "прямо", ends: false, items: [] },
					{ label: "через", ends: false, items: ["В"] },
				],
			},
			"Б",
			"Г",
		]);
		expect(linksOf(flow)).toEqual(["В -> Г: сразу"]);
	});

	test("a note stands beside the screen it follows, in every way of writing a flow", () => {
		const activity = parsed(
			`${screen("Скачана")}\nnote right: Индекс остается,\nnote left\n  если модель та же\n  и файл цел\nend note`,
		);
		expect(nodesOf(activity.items)[0].notes).toEqual([
			{ side: "right", text: "Индекс остается," },
			{ side: "left", text: "если модель та же\nи файл цел" },
		]);
		const box = boxes(["Есть", "Нет"], ["Есть --> Нет : Удалить", "note right of Нет : место освободилось"]);
		expect(nodesOf(box.items).map((node) => node.notes)).toEqual([
			undefined,
			[{ side: "right", text: "место освободилось" }],
		]);
		const legacy = parsed(
			`(*) --> "{{\nsalt\n{+ Есть }\n}}" as a\nnote left: модель скачана\na --> "{{\nsalt\n{+ Нет }\n}}" as b`,
		);
		expect(nodesOf(legacy.items)[0].notes).toEqual([{ side: "left", text: "модель скачана" }]);
		expect(saltText(`${screen("Скачана")}\nnote right: Индекс остается`)).toContain("Индекс остается");
	});

	test("two arrows back to one screen are one link with both labels", () => {
		const flow = boxes(
			["Нет", "Есть"],
			["Нет --> Есть : Скачать", "Есть --> Нет : Удалить", "Есть --> Нет : файл поврежден"],
		);
		expect(linksOf(flow)).toEqual(["Есть -> Нет: Удалить / файл поврежден"]);
	});

	test("two arrows to one screen are one way with both labels", () => {
		const flow = boxes(["Диалог", "Каталог"], ["Диалог --> Каталог : Сохранить", "Диалог --> Каталог : Отмена"]);
		expect(outline(flow.items)).toEqual(["Диалог", "(Сохранить / Отмена) Каталог"]);
		expect(flow.links).toEqual([]);
	});
});

describe("A flow keeps the diagram's title", () => {
	const SCREENS = ":{{\nsalt\n{+ Диалог }\n}};\n-> Экспортировать;\n:{{\nsalt\n{+ Сборка }\n}};";

	test("a title line, in each of the three ways of writing a flow", () => {
		expect(parsed(SONNET).title).toBe("Экспорт в PDF");
		expect(parsed(`title Экспорт\n${SCREENS}`).title).toBe("Экспорт");
		expect(
			parsed('title Экспорт\n(*) --> "{{\nsalt\n{+ Диалог }\n}}" as а\nа --> "{{\nsalt\n{+ Сборка }\n}}" as б')
				.title,
		).toBe("Экспорт");
		expect(
			parsed(
				"title Экспорт\nrectangle а {\n salt\n {+ Диалог }\n}\nrectangle б {\n salt\n {+ Сборка }\n}\nа --> б",
			).title,
		).toBe("Экспорт");
	});

	test("a title block as one line", () => {
		expect(parsed(`title\nЭкспорт\n  в PDF\nend title\n${SCREENS}`).title).toBe("Экспорт в PDF");
	});

	test("the first title of several, and none from a row of a screen", () => {
		expect(parsed(`title Первый\ntitle Второй\n${SCREENS}`).title).toBe("Первый");
		const flow = parsed(":{{\nsalt\n{+\ntitle Строка макета\n}\n}};\n-> дальше;\n:{{\nsalt\n{+ Сборка }\n}};");
		expect(flow.title).toBeUndefined();
	});
});

describe("A diagram that cannot be read never breaks the article it is in", () => {
	const screen = ":{{\nsalt\n{+ Окно }\n}};";
	test.each([
		["a stop before the first case", `${screen}\nswitch (Что?)\nend`],
		[
			"a box indented with no-break spaces",
			`  rectangle А {\n salt\n {+ А }\n}\nrectangle Б {\n salt\n {+ Б }\n}\nА --> Б`,
		],
		[
			"a screen ten thousand branches deep",
			`${"if (а) then (б)\n".repeat(10_000)}${screen}\n${"endif\n".repeat(10_000)}`,
		],
		["a screen of two hundred thousand rows", `:{{\nsalt\n{\n${"  ряд\n".repeat(200_000)}}\n}};`],
		["an unclosed bracket", `${screen}\nif (Да? then (да)\n${screen}\nendif`],
		["an arrow from nowhere", `-->[дальше] "{{\nsalt\n{+ а }\n}}" as а`],
	])("%s", (_, source) => {
		expect(() => parseSaltFlow(source)).not.toThrow();
		expect(() => isSaltFence("plantuml", source)).not.toThrow();
	});

	test("nor does any mix of the statements a flow is made of", () => {
		const parts = [
			":{{\nsalt\n{+ а }\n}};",
			":шаг;",
			"-> далее;",
			"if (а) then (б)",
			"elseif (в) then (г)",
			"else (д)",
			"endif",
			"switch (а)",
			"case (б)",
			"endswitch",
			"repeat",
			"repeat while (а)",
			"while (а)",
			"endwhile",
			"stop",
			"start",
			'(*) --> "{{\nsalt\n{+ а }\n}}" as а',
			"а -->[б] в",
			"rectangle а {\n salt\n {+ а }\n}",
			"а --> б : в",
			"skinparam a {",
			"}",
			"title",
			"end title",
			"' заметка",
			"/' блок",
			"'/",
			"{{",
			"}}",
			"(",
			")",
			'"',
		];
		let seed = 7;
		const random = () => {
			seed = (seed * 1103515245 + 12345) % 2 ** 31;
			return seed / 2 ** 31;
		};
		for (let k = 0; k < 2000; k++) {
			const source = Array.from(
				{ length: 1 + Math.floor(random() * 12) },
				() => parts[Math.floor(random() * parts.length)],
			).join("\n");
			expect(() => parseSaltFlow(`${source}\n' ${k}`)).not.toThrow();
		}
	});
});

describe("A diagram with anything we do not draw stays PlantUML's", () => {
	const screen = ":{{\nsalt\n{+ Окно }\n}};";
	test.each([
		["a plain Salt mockup", "{+\n  [OK]\n}"],
		["@startsalt", "@startsalt\n{ [OK] }\n@endsalt"],
		["steps without a single screen", "@startuml\n:Шаг;\n:Ещё шаг;\n@enduml"],
		["a swimlane", `|Пользователь|\n${screen}`],
		["a note on an arrow", `${screen}\n-> далее;\nnote on link: подсказка\n${screen}`],
		["parallel ways", `fork\n${screen}\nfork again\n${screen}\nend fork`],
		["a diagram of another kind inside a box", ":{{\numl\nBob -> Alice\n}};"],
		["an if never closed", `if (Да?) then (да)\n${screen}`],
		["a sequence diagram", `Bob -> Alice : ${screen}`],
		["a box holding other boxes", "rectangle Окно {\n  rectangle Кнопка\n}\nОкно --> Кнопка"],
	])("%s", (_, source) => {
		expect(parseSaltFlow(source)).toBeNull();
	});
});

describe("A flow is Salt for the rest of Gramax", () => {
	test("in a plantuml or plant-uml block it is drawn by Gramax, not by the diagram service", () => {
		expect(isSaltSource(EXPORT)).toBe(true);
		expect(isSaltFence("plantuml", EXPORT)).toBe(true);
		expect(isSaltFence("plant-uml", EXPORT)).toBe(true);
		expect(isSaltSource("@startuml\n:Шаг;\n@enduml")).toBe(false);
	});

	test("search finds the words of every screen and of every arrow", () => {
		expect(saltText(SONNET)).toEqual(
			expect.arrayContaining([
				"Статья «Начало работы»",
				"клик «Экспортировать»",
				"Сборка успешна?",
				"нет",
				"Повторить",
				"Нажал «Повторить»? · да",
			]),
		);
	});
});

describe("Reading a flow takes time linear in the source", () => {
	// Eight times the source takes 8 times longer if linear and 64 if quadratic. A run under load stretched a 4x step
	// to 6.2, so the limit leaves room for noise on both sides.
	const LINEAR_LIMIT = 24;
	let run = 0;
	/** The best of three runs, each source new: a remembered answer would time nothing. */
	const timeOf = (source: string) =>
		Math.min(
			...[0, 1, 2].map(() => {
				const fresh = `${source}\n' ${run++}`;
				const start = performance.now();
				parseSaltFlow(fresh);
				return performance.now() - start;
			}),
		);
	const SCREEN = ":{{\nsalt\n{+ а }\n}};\n";
	const BOX = "rectangle а {\n salt\n {+ а }\n}\n";

	// Each source gets through to the readers -- valid statements, or one long line they must look at.
	test.each([
		["labels", (n: number) => SCREEN + "-> а;\n".repeat(n / 6)],
		["steps", (n: number) => SCREEN + ":а;\n".repeat(n / 4)],
		["settings", (n: number) => SCREEN + "skinparam а б\n".repeat(n / 14)],
		["an activity that never ends", (n: number) => `${SCREEN}:а\n${"б\n".repeat(n / 2)}`],
		["a line of dashes", (n: number) => SCREEN + "-".repeat(n)],
		["a line of dots after a box", (n: number) => `${BOX}${".".repeat(n)}!`],
		["arrows between boxes", (n: number) => `${BOX}${"а --> а : б\n".repeat(n / 11)}`],
		["a long condition", (n: number) => `${SCREEN}if (а${")is (".repeat(n / 5)}`],
		["a long loop condition", (n: number) => `${SCREEN}repeat\n${SCREEN}repeat while (а${") not (".repeat(n / 7)}`],
		["an old arrow of dashes", (n: number) => `(*) --> "{{\nsalt\n{+ а }\n}}" as а\nа ${"-".repeat(n)}`],
		["an open quote", (n: number) => `(*) --> "{{\nsalt\n{+ а }\n}}" as а\nа --> "${"б\n".repeat(n / 2)}`],
	])("%s", (_, make) => {
		timeOf(make(1000));
		const small = timeOf(make(50_000));
		const large = timeOf(make(400_000));
		expect(large).toBeLessThan(500);
		expect(large / Math.max(small, 1)).toBeLessThan(LINEAR_LIMIT);
	});
});
