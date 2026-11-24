import parseSalt from "./parseSalt";
import renderSalt from "./renderSalt";

const textOf = (html: string) => html.replace(/<[^>]*>/g, "");

const CODEX_ANSWERS = [
	`@startsalt
{+
  <b>Публикация
  {#
    Выбор | Статья | Статус | Проверка
    [X] | Введение | изменена | —
    [X] | (без названия) | добавлена | <color:red>Ошибка: Нет названия</color>
    [X] | Полезные ресурсы | изменена | <color:orange>Предупреждение: Битая ссылка</color>
    [X] | Архив | удалена | —
  }
  --
  Ошибок: 1 • Предупреждений: 1
  [<color:gray>Опубликовать (недоступно)</color>]
}
@endsalt`,
	`@startsalt
{+
  <b>Настройки статьи
  {/ <b>Общие | Доступ }
  {
    Название | "Введение                  "
    Язык | ^Русский^
  }
  {
    (X) Комментарии включены
    () Комментарии выключены
  }
  --
  { [Отмена] | [Сохранить] }
}
@endsalt`,
	`@startsalt
{
  { "перевы                          " | [Найти] }
  {+
    Перевыпуск карты
    Перевыборы председателя
    Перевыполнение плана
    Перевыставление счёта
  }
}
@endsalt`,
];

describe("Salt mockup", () => {
	test("the root is inert, so focus and clicks never enter the mockup", () => {
		expect(renderSalt("[OK]")).toBe(
			'<div class="salt" inert style="contain:paint"><div class="salt-grid" style="grid-template-columns:repeat(1,auto)"><div class="salt-cell"><span class="salt-button">OK</span></div></div></div>',
		);
	});

	describe("draws each construction of the epic", () => {
		test.each([
			["{+\n a \n}", 'class="salt-grid border"'],
			["{#\n a | b \n}", 'class="salt-grid all"'],
			["{!\n a | b \n}", 'class="salt-grid cols"'],
			["{-\n a \n b \n}", 'class="salt-grid rows"'],
			['{^"Свойства"\n a \n}', '<fieldset class="salt-group"><legend>Свойства</legend>'],
			[
				"{/ <b>Общие | Доступ }",
				'<span class="salt-tab on"><b>Общие</b></span><span class="salt-tab">Доступ</span>',
			],
			["{/ Общие | Доступ }", '<span class="salt-tab on">Общие</span>'],
			[
				"{* Файл | Правка\n Файл | Открыть | - | Выход }",
				'<span class="salt-menu-item on">Файл</span><span class="salt-menu-item">Правка</span>',
			],
			[
				"{* Файл | Правка\n Файл | Открыть | - | Выход }",
				'<div class="salt-menu-list"><span>Открыть</span><hr><span>Выход</span></div>',
			],
			["{T\n + Каталог\n ++ Карты\n}", '<span class="salt-tree-mark open"></span>Каталог'],
			[
				"{T\n + Каталог\n ++ Карты\n}",
				'<span style="padding-left:1.25em"><span class="salt-tree-mark"></span>Карты',
			],
			["[X] Показывать", '<span class="salt-check on"></span>Показывать'],
			["[] Скрывать", '<span class="salt-check"></span>Скрывать'],
			["(X) включены", '<span class="salt-radio on"></span>включены'],
			["() выключены", '<span class="salt-radio"></span>выключены'],
			["[Отмена]", '<span class="salt-button">Отмена</span>'],
			["[<b>Сохранить]", '<span class="salt-button primary"><b>Сохранить</b></span>'],
			["[**Сохранить**]", '<span class="salt-button primary"><b>Сохранить</b></span>'],
			["[<b>Save</b> more]", '<span class="salt-button primary"><b>Save</b> more</span>'],
			[
				"[<color:gray>Опубликовать</color>]",
				'<span class="salt-button disabled"><span class="salt-c-muted">Опубликовать</span></span>',
			],
			[
				"[<color:gray>Off</color> now]",
				'<span class="salt-button disabled"><span class="salt-c-muted">Off</span> now</span>',
			],
			[
				"{* Файл | Правка\n Файлы | Открыть }",
				'<div class="salt-menu-list"><span class="salt-menu-title">Файлы</span><span>Открыть</span></div>',
			],
			['"Введение    "', '<span class="salt-input" style="min-width:12ch">Введение</span>'],
			["^Русский^", '<span class="salt-drop"><span class="salt-input">Русский</span></span>'],
			[
				"^Черновик^Черновик^На проверке^",
				'<span class="salt-list"><span class="salt-item">Черновик</span><span class="salt-item">На проверке</span></span>',
			],
			["a\n--\nb", '<hr class="salt-separator solid">'],
			["a\n==\nb", '<hr class="salt-separator double">'],
			["a\n..\nb", '<hr class="salt-separator dotted">'],
			["a\n~~\nb", '<hr class="salt-separator dashed">'],
			["a | . | b", '<div class="salt-cell"></div>'],
			["a | * | b\nc | d | e", '<div class="salt-cell" style="grid-column:span 2">a</div>'],
			["<color:red>Ошибка", '<span class="salt-c-error">Ошибка</span>'],
			["<&pencil>", '<span class="salt-icon">✎</span>'],
			["<img:https://gram.ax/a.png>", '<img src="https://gram.ax/a.png" alt="">'],
		])("%s", (source, fragment) => {
			expect(renderSalt(source)).toContain(fragment);
		});

		test("a nested block takes the top of its cell", () => {
			expect(renderSalt("{\n a | {\n b \n}\n}")).toContain('<div class="salt-cell box">');
		});
	});

	describe("recognises a widget by the whole cell, as PlantUML does", () => {
		test("brackets and parentheses inside text stay text", () => {
			expect(textOf(renderSalt("Отправить steal() и [черновик] позже"))).toBe(
				"Отправить steal() и [черновик] позже",
			);
		});

		test("a checkbox only opens a cell", () => {
			expect(renderSalt("Выбрано [X] два")).not.toContain("salt-check");
		});
	});

	describe("never loses text and never throws", () => {
		test.each([
			["{/ }", ""],
			["{* }", ""],
			["{a", "a"],
			["a}b", "a}b"],
			["{\n x \n}\nхвост", "xхвост"],
			["{T\n}", ""],
			["{I am here | x}", "I am herex"],
			['{^"A"^"B" x}', '^"A"^"B" x'],
		])("%s", (source, text) => {
			expect(textOf(renderSalt(source))).toBe(text);
		});

		test("skinparam lines and PlantUML comments are skipped", () => {
			expect(
				textOf(renderSalt("@startsalt\nskinparam handwritten true\n' комментарий\n{\n a \n}\n@endsalt")),
			).toBe("a");
		});

		test("nesting deeper than 32 keeps the rest as text", () => {
			const source = `${"{".repeat(40)}x${"}".repeat(40)}`;
			expect(textOf(renderSalt(source))).toContain("x");
		});

		test("random markup never makes it throw", () => {
			const alphabet = [
				"{",
				"}",
				"|",
				"[",
				"]",
				"(",
				")",
				'"',
				"^",
				"<",
				">",
				"/",
				"*",
				"_",
				"+",
				"#",
				"T",
				"\n",
				"a",
				"X",
				" ",
				"<b>",
				"</b>",
				"<&x>",
				"<color:red>",
				"--",
				".",
			];
			let seed = 7;
			const random = () => {
				seed = (seed * 16807) % 2147483647;
				return seed / 2147483647;
			};
			for (let run = 0; run < 500; run++) {
				const source = Array.from({ length: 60 }, () => alphabet[Math.floor(random() * alphabet.length)]).join(
					"",
				);
				expect(() => renderSalt(source)).not.toThrow();
			}
		});
	});

	describe("takes time linear in the source", () => {
		// Eight times the source takes 8 times longer if linear and 64 if quadratic. A run under load stretched a 4x step
		// to 7.4, so the limit leaves room for noise on both sides.
		const LINEAR_LIMIT = 24;

		/** The best of three runs: a garbage collection in one of them is noise, not complexity. */
		const timeOf = (source: string) =>
			Math.min(
				...[0, 1, 2].map(() => {
					const start = performance.now();
					renderSalt(source);
					return performance.now() - start;
				}),
			);

		test.each([
			"[",
			"<a",
			'"',
			"{",
			"<textarea>x</textarea>",
			"\n",
			" \n",
			"[\n",
			"<a\n",
			"<b>",
			"<span>",
			"<b>//",
			"<span></i>",
		])("%j repeated", (unit) => {
			const of = (length: number) => unit.repeat(Math.ceil(length / unit.length));
			timeOf(of(1000));
			const small = timeOf(of(50_000));
			const large = timeOf(of(400_000));
			expect(large / Math.max(small, 1)).toBeLessThan(LINEAR_LIMIT);
		});

		// One long construction rather than many short ones; it stays under the tag length limit, so it is read as a tag.
		test.each([
			["spaces inside a tag", (length: number) => `<a${" ".repeat(length)}<b>`],
			["letters of a tag name", (length: number) => `<${"a".repeat(length)}<b>`],
			["a word in a style", (length: number) => `<span style="color:${"a".repeat(length)}">x</span>`],
			["unclosed comments in a style", (length: number) => `<span style="${"/*x".repeat(length / 3)}">x</span>`],
			["modifiers before a word", (length: number) => `{${"+".repeat(length)}x`],
			["captions before a word", (length: number) => `{${'^"a"'.repeat(length / 4)}x`],
		])("%s", (_, source) => {
			timeOf(source(1000));
			const small = timeOf(source(7_500));
			const large = timeOf(source(60_000));
			expect(large / Math.max(small, 1)).toBeLessThan(LINEAR_LIMIT);
		});
	});

	describe("draws the Codex answers without a construction it does not know", () => {
		test.each(CODEX_ANSWERS.map((answer, k) => [k + 1, answer]))("answer %i", (_, answer) => {
			const text = textOf(renderSalt(answer as string));
			expect(text).not.toMatch(/[{}|[\]^]/);
			expect(text).not.toContain("@startsalt");
		});
	});
});

describe("Salt parser", () => {
	test("spaces after a block are not a cell of their own", () => {
		const [row] = parseSalt("{\n  {+ Клик } | или | {+ Каталог }  \n}").rows;
		expect(row.map((cell) => (typeof cell === "string" ? cell : "block"))).toEqual(["block", "или", "block"]);
	});

	test("a block with a single cell unwraps to that block", () => {
		expect(parseSalt("{+\n a | b \n}")).toEqual({ mods: "+", rows: [["a", "b"]] });
	});

	test("a group keeps its caption apart from the modifiers", () => {
		expect(parseSalt('{^"Свойства"\n a \n}')).toEqual({ mods: "^", title: "Свойства", rows: [["a"]] });
	});

	test("a bar inside a literal does not split the cell", () => {
		expect(parseSalt('{ "a | b" | [c | d] | <span title="e | f">g</span> }').rows).toEqual([
			['"a | b"', "[c | d]", '<span title="e | f">g</span>'],
		]);
	});
});
