import {
	configureSaltLanguage,
	SALT_LANGUAGE,
	saltTokenizer,
} from "@components/Atoms/FileInput/languageConfig/configs/salt";

type Rule = [RegExp, string, string?];

/**
 * Reads a line the way Monarch does: at each position the first rule of the current state that matches there wins,
 * `@name` enters a state and `@pop` leaves it; a character no rule takes is plain text. Plain runs are merged.
 */
const tokensOf = (line: string): [string, string][] => {
	const states = saltTokenizer.tokenizer as unknown as Record<string, Rule[]>;
	const stack = ["root"];
	const tokens: [string, string][] = [];
	const push = (text: string, token: string) => {
		const last = tokens.at(-1);
		if (last && last[1] === token && token === "") last[0] += text;
		else tokens.push([text, token]);
	};
	let at = 0;
	while (at < line.length) {
		const rule = states[stack.at(-1)].find(([pattern]) => {
			const sticky = new RegExp(pattern.source, `${pattern.flags}y`);
			sticky.lastIndex = at;
			return sticky.test(line) && sticky.lastIndex > at;
		});
		if (!rule) {
			push(line[at], "");
			at++;
			continue;
		}
		const [pattern, token, next] = rule;
		const sticky = new RegExp(pattern.source, `${pattern.flags}y`);
		sticky.lastIndex = at;
		const [text] = sticky.exec(line);
		push(text, token);
		at += text.length;
		if (next === "@pop") stack.pop();
		else if (next) stack.push(next.slice(1));
	}
	return tokens;
};

const painted = (line: string) => tokensOf(line).filter(([, token]) => token);

describe("Salt highlighting in the editing window", () => {
	test("is a language of its own", () => {
		let registered: string;
		configureSaltLanguage({
			languages: {
				register: ({ id }: { id: string }) => (registered = id),
				setLanguageConfiguration: () => undefined,
				setMonarchTokensProvider: () => undefined,
			},
		} as never);
		expect(registered).toBe(SALT_LANGUAGE);
	});

	test.each([
		["{+", [["{+", "keyword"]]],
		[
			'{^"Свойства"',
			[
				["{", "keyword"],
				['^"Свойства"', "string"],
			],
		],
		[
			"[X] Тарифы | (X) включены",
			[
				["[X]", "type"],
				["|", "delimiter"],
				["(X)", "type"],
			],
		],
		[
			"[Отмена] | [<b>Сохранить]",
			[
				["[Отмена]", "type"],
				["|", "delimiter"],
				["[<b>Сохранить]", "type"],
			],
		],
		[
			'Название | "Введение   " | ^Русский^Английский^',
			[
				["|", "delimiter"],
				['"Введение   "', "string"],
				["|", "delimiter"],
				["^Русский^Английский^", "string"],
			],
		],
		["  --", [["  --", "keyword"]]],
		["  ++ Карты", [["  ++", "keyword"]]],
		["' заметка", [["' заметка", "comment"]]],
		["@startsalt", [["@startsalt", "keyword"]]],
		[
			"<color:red>Ошибка</color> <&pencil>",
			[
				["<color:red>", "tag"],
				["</color>", "tag"],
				["<&pencil>", "tag"],
			],
		],
		[
			'<mark class="error">Нет</mark>',
			[
				["<mark", "tag"],
				["class", "attribute.name"],
				["=", "delimiter"],
				['"error"', "attribute.value"],
				[">", "tag"],
				["</mark", "tag"],
				[">", "tag"],
			],
		],
		[
			"**Сохр**анить",
			[
				["**", "keyword"],
				["**", "keyword"],
			],
		],
		["@startuml", [["@startuml", "keyword"]]],
		["if (Собралось?) then (да)", [["if", "keyword"]]],
		["  repeat while (Повторить)", [["  repeat while", "keyword"]]],
		[":{{", [[":{{", "keyword"]]],
		["}};", [["}};", "keyword"]]],
		["-> Экспортировать;", [["->", "delimiter"]]],
		[
			"article -right->[Экспортировать] dialog",
			[
				["-right->", "delimiter"],
				["[Экспортировать]", "type"],
			],
		],
		[
			'rectangle "Диалог" as dialog {',
			[
				["rectangle", "keyword"],
				['"Диалог"', "string"],
				["{", "keyword"],
			],
		],
	])("paints %j", (line, expected) => {
		expect(painted(line)).toEqual(expected);
	});

	test.each(["a < b", "https://gram.ax", "(без названия)", "3 из 5"])("leaves %j as text", (line) => {
		expect(painted(line)).toEqual([]);
	});
});
