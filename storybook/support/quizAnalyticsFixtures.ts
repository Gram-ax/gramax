import type {
	QuizFormAnswerItem,
	QuizFormAnswers,
	QuizStoredQuestion,
	QuizTestAnswerData,
} from "@ext/enterprise/components/admin/settings/quiz/types/QuizComponentTypes";
import type { CheckAnswer, QuizUser, StoredAnswer } from "@ext/markdown/elements/answer/types";
import type { Question } from "@ext/markdown/elements/question/types";
import { getQuizResult } from "@ext/quiz/logic/getQuizResult";
import { restrictToVisible } from "@ext/quiz/logic/restrictToVisible";
import type { StoredQuizSettings } from "@ext/quiz/models/types";
import { numberAttempts } from "./numberAttempts";

type Rand = {
	u: () => number;
	n: () => number;
	pick: <T>(items: readonly T[]) => T;
	windex: (weights: readonly number[]) => number;
	shuffle: <T>(items: readonly T[]) => T[];
};

const mulberry32 = (initial: number) => {
	let seed = initial;
	return () => {
		seed |= 0;
		seed = (seed + 0x6d2b79f5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
};

const makeRand = (seed: number): Rand => {
	const r = mulberry32(seed);
	return {
		u: r,
		n() {
			let a = 0;
			let b = 0;
			while (!a) a = r();
			while (!b) b = r();
			return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * b);
		},
		pick: (items) => items[Math.floor(r() * items.length)],
		windex(weights) {
			let x = r() * weights.reduce((sum, w) => sum + w, 0);
			for (let i = 0; i < weights.length; i++) {
				x -= weights[i];
				if (x <= 0) return i;
			}
			return weights.length - 1;
		},
		shuffle(items) {
			const out = [...items];
			for (let i = out.length - 1; i > 0; i--) {
				const j = Math.floor(r() * (i + 1));
				[out[i], out[j]] = [out[j], out[i]];
			}
			return out;
		},
	};
};

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
const pad = (n: number) => String(n).padStart(2, "0");
const isoDate = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const dayAdd = (d: Date, n: number) => new Date(d.getTime() + n * 86400000);
const atMinute = (start: Date, day: number, minute: number) => new Date(dayAdd(start, day).getTime() + minute * 60000);

type Person = QuizUser;

const FIRST_NAMES = ["Анна", "Мария", "Ольга", "Ирина", "Алексей", "Дмитрий", "Иван", "Сергей"];
const LAST_NAMES = ["Волков", "Морозов", "Орлов", "Попов", "Смирнов"];
const WORK_DOMAIN = "@example.test";

const DIRECTORY: Person[] = Array.from({ length: 900 }, (_, index) => {
	const firstIndex = index % FIRST_NAMES.length;
	const lastName = LAST_NAMES[Math.floor(index / FIRST_NAMES.length) % LAST_NAMES.length];
	const surname = firstIndex < 4 ? `${lastName}а` : lastName;
	const id = index + 1;
	return { name: `${FIRST_NAMES[firstIndex]} ${surname} ${id}`, email: `participant-${id}${WORK_DOMAIN}` };
});
const AUTHORS = [12, 47, 88, 140, 203, 255, 310, 377, 402, 451, 503, 560, 618, 702, 777].map((i) => DIRECTORY[i]);
const MANAGERS = Array.from({ length: 36 }, (_, i) => DIRECTORY[850 - i * 3]);

type Submission = { email: string; at: Date; answers: CheckAnswer[]; day: number };

type DayCurve = {
	start: Date;
	days: number;
	base: number;
	launch: number;
	decay: number;
	rush?: number;
	reminders?: number[];
};

const dayWeights = (cfg: DayCurve): number[] => {
	const weights: number[] = [];
	for (let d = 0; d < cfg.days; d++) {
		const dow = dayAdd(cfg.start, d).getUTCDay();
		let v =
			cfg.base +
			cfg.launch * Math.exp(-d / cfg.decay) +
			(cfg.rush && d >= cfg.days - 5 ? (d - (cfg.days - 6)) * cfg.rush : 0);
		for (const rd of cfg.reminders ?? []) {
			if (d === rd) v += cfg.launch * 0.45;
			if (d === rd + 1) v += cfg.launch * 0.15;
		}
		if (dow === 0 || dow === 6) v *= 0.15;
		weights.push(v);
	}
	return weights;
};

const LETTERS = "abcdefghij";
const opts = (qid: string, titles: string[], correct: number[] = []): QuizTestAnswerData[] =>
	titles.map((title, i) => ({ id: `${qid}-${LETTERS[i]}`, title, correct: correct.includes(i) }));
const slot = (qid: string, kind: string, extra: Partial<QuizTestAnswerData> = {}): QuizTestAnswerData[] => [
	{ id: `${qid}-${kind}`, title: "", correct: null, ...extra },
];
const choose = (qid: string, indexes: number[]): StoredAnswer =>
	Object.fromEntries(indexes.map((i) => [`${qid}-${LETTERS[i]}`, true]));

type SurveyContext = { R: Rand; e: number; person: Person; date: Date; chosen: ReadonlySet<string> };
type SurveySim = (c: SurveyContext) => StoredAnswer | null;
type SurveyItem = readonly [QuizStoredQuestion, SurveySim];

const pos = (x: number) => Math.max(0.15, x);
const pickOne = (c: SurveyContext, qid: string, weights: number[]) => choose(qid, [c.R.windex(weights)]);
const pickMany = (c: SurveyContext, qid: string, probs: number[]) =>
	choose(
		qid,
		probs.flatMap((p, i) => (c.R.u() < p ? [i] : [])),
	);
const atLeastOne = (qid: string, picked: StoredAnswer) => (Object.keys(picked).length ? picked : choose(qid, [0]));
const textPool = (qid: string, pool: string[], share: number): SurveySim => {
	let i = -1;
	return (c) => {
		if (c.R.u() >= share) return null;
		i = (i + 1 + Math.floor(c.R.u() * 3)) % pool.length;
		return { [`${qid}-t`]: pool[i] };
	};
};

const isVisibleBy = (showIf: string[] | undefined, chosen: ReadonlySet<string>) =>
	!showIf || showIf.some((id) => chosen.has(id));

const rememberChosen = (chosen: Set<string>, stored: StoredAnswer) => {
	for (const [id, value] of Object.entries(stored)) if (value === true) chosen.add(id);
};

type SurveyForm = {
	id: string;
	articleId: number;
	title: string;
	path: string;
	items: SurveyItem[];
	versionDays: number[];
};

const choiceQuestion = (
	id: string,
	type: "one" | "select" | "many",
	title: string,
	titles: string[],
	extra: Partial<QuizStoredQuestion> = {},
): QuizStoredQuestion => ({ id, type, required: true, title, answers: opts(id, titles), ...extra });

const portalForm = (): SurveyForm => ({
	id: "portal-feedback",
	articleId: 102,
	title: "Обратная связь по порталу документации",
	path: "Обучение / Опросы",
	versionDays: [0, 14],
	items: [
		[
			choiceQuestion("q1", "one", "Как часто вы пользуетесь порталом документации?", [
				"Каждый день",
				"Несколько раз в неделю",
				"Раз в неделю",
				"Реже раза в неделю",
			]),
			(c) => pickOne(c, "q1", [pos(3.2 + c.e), 3.5, 1.6, pos(1.2 - 0.4 * c.e)]),
		],
		[
			choiceQuestion("q2", "select", "В каком офисе вы работаете?", [
				"Москва",
				"Санкт-Петербург",
				"Казань",
				"Новосибирск",
				"Екатеринбург",
				"Работаю удалённо",
			]),
			(c) => pickOne(c, "q2", [42, 18, 10, 8, 7, 15]),
		],
		[
			choiceQuestion(
				"q3",
				"select",
				"Какие разделы вы открываете чаще всего?",
				[
					"Инструкции для сотрудников",
					"Регламенты и политики",
					"Техническая документация",
					"База знаний поддержки",
					"Новости и релизы",
					"Онбординг",
				],
				{ multiple: true },
			),
			(c) => atLeastOne("q3", pickMany(c, "q3", [0.62, 0.38, 0.41, 0.33, 0.24, 0.12])),
		],
		[
			choiceQuestion("q4", "one", "Удалось ли вам найти нужную информацию в последний раз?", [
				"Да, сразу",
				"Да, но не сразу",
				"Нет",
			]),
			(c) =>
				pickOne(c, "q4", [
					pos(5 + 1.6 * c.e + (c.chosen.has("q2-f") ? -1.2 : 0) + (c.chosen.has("q1-a") ? 1 : 0)),
					3.2,
					pos(1.6 - 0.6 * c.e),
				]),
		],
		[
			{
				id: "q5",
				type: "text",
				required: false,
				showIf: ["q4-b", "q4-c"],
				title: "Что именно не получилось найти?",
				answers: slot("q5", "t", { type: "text" }),
			},
			textPool(
				"q5",
				[
					"Регламент командировок — нашёл только старую версию.",
					"Инструкцию по подключению VPN с личного ноутбука.",
					"Шаблоны договоров, поиск выдаёт десятки похожих страниц.",
					"Где оформить отпуск задним числом.",
					"Описание API платёжного сервиса — статья устарела.",
					"Контакты ответственного за раздел.",
					"Как заказать пропуск для гостя.",
					"Список праздничных дней с переносами.",
					"Порядок согласования закупки.",
					"Инструкцию по новой CRM.",
					"Политику хранения данных клиентов.",
					"Как восстановить доступ к почте.",
				],
				0.55,
			),
		],
		[
			choiceQuestion(
				"q6",
				"many",
				"Что вы сделали, когда не нашли информацию?",
				["Спросил коллегу", "Написал в поддержку", "Нашёл в другом источнике", "Бросил поиск"],
				{ showIf: ["q4-c"] },
			),
			(c) => atLeastOne("q6", pickMany(c, "q6", [0.64, 0.32, 0.27, 0.18])),
		],
		[
			{
				id: "q7",
				type: "date",
				required: false,
				title: "Когда вы в последний раз обращались в поддержку из-за документации?",
				answers: slot("q7", "d", { type: "date" }),
			},
			(c) =>
				c.R.u() < 0.46
					? { "q7-d": isoDate(dayAdd(c.date, -Math.floor(-Math.log(c.R.u() || 1e-6) * 12))) }
					: null,
		],
		[
			{
				id: "q8",
				type: "user",
				multiple: true,
				required: false,
				title: "Кого из коллег вы бы отметили за полезные статьи?",
				answers: slot("q8", "u", { type: "user" }),
			},
			(c) => {
				if (c.R.u() > 0.38) return null;
				const count = c.R.u() < 0.7 ? 1 : 2;
				const out: QuizUser[] = [];
				while (out.length < count) {
					const author = AUTHORS[c.R.windex(AUTHORS.map((_, i) => 1 / (i + 1.3)))];
					if (!out.some((x) => x.email === author.email))
						out.push({ email: author.email, name: author.name });
				}
				return { "q8-u": out };
			},
		],
		[
			{
				id: "q9",
				type: "text",
				required: false,
				title: "Что улучшить в портале в первую очередь?",
				answers: slot("q9", "t", { type: "text" }),
			},
			textPool(
				"q9",
				[
					"Сделать поиск умнее: искать по смыслу, а не по точным словам.",
					"Показывать дату последнего обновления статьи на видном месте.",
					"Добавить оглавление в длинные регламенты.",
					"Убрать дубли — одна и та же инструкция лежит в трёх разделах.",
					"Нужна мобильная версия, с телефона неудобно.",
					"Подсвечивать устаревшие статьи.",
					"Больше скриншотов в инструкциях.",
					"Сделать подписку на изменения раздела.",
					"Понятнее назвать разделы, сейчас приходится угадывать.",
					"Добавить кнопку «Сообщить об ошибке» прямо в статье.",
					"Ускорить загрузку больших статей.",
					"Сделать единый глоссарий терминов.",
					"Показывать ответственного за статью.",
					"Всё устраивает, спасибо команде.",
				],
				0.34,
			),
		],
		[
			{
				id: "q10",
				type: "text",
				required: false,
				title: "Оставьте email, если готовы поучаствовать в интервью о портале",
				answers: slot("q10", "e", { type: "text", format: "email" }),
			},
			(c) =>
				c.R.u() < 0.17
					? { "q10-e": c.R.u() < 0.85 ? c.person.email : c.person.email.replace(WORK_DOMAIN, "@gmail.com") }
					: null,
		],
	],
});

const docDayForm = (): SurveyForm => ({
	id: "docday-registration",
	articleId: 103,
	title: "Регистрация на Doc Day 2026",
	path: "Мероприятия",
	versionDays: [0],
	items: [
		[
			choiceQuestion("r1", "one", "Как вы будете участвовать?", ["Очно", "Онлайн"]),
			(c) => pickOne(c, "r1", [44, 56]),
		],
		[
			choiceQuestion(
				"r2",
				"select",
				"Из какого города вы приедете?",
				["Москва", "Санкт-Петербург", "Казань", "Новосибирск", "Екатеринбург"],
				{ showIf: ["r1-a"] },
			),
			(c) => pickOne(c, "r2", [55, 18, 11, 8, 8]),
		],
		[
			{
				id: "r3",
				type: "date",
				required: true,
				showIf: ["r2-b", "r2-c", "r2-d", "r2-e"],
				title: "Даты командировки",
				answers: slot("r3", "d", { type: "date" }),
			},
			(c) => {
				const from = dayAdd(
					new Date(Date.UTC(2026, 10, 19)),
					-(c.R.u() < 0.6 ? 1 : 0) - (c.R.u() < 0.1 ? 1 : 0),
				);
				const length = c.R.windex([10, 55, 30, 5]);
				return { "r3-d": `${isoDate(from)}/${isoDate(dayAdd(from, length + 1))}` };
			},
		],
		[
			choiceQuestion("r4", "many", "Какие секции вам интересны?", [
				"Docs as Code",
				"Поиск и навигация",
				"Локализация",
				"Метрики документации",
				"Онбординг через документацию",
			]),
			(c) => atLeastOne("r4", pickMany(c, "r4", [0.58, 0.47, 0.21, 0.36, 0.29])),
		],
		[
			{
				id: "r5",
				type: "user",
				required: true,
				title: "Кто ваш руководитель?",
				answers: slot("r5", "u", { type: "user" }),
			},
			(c) => {
				const manager = MANAGERS[c.R.windex(MANAGERS.map((_, i) => 1 / Math.sqrt(i + 1)))];
				return { "r5-u": [{ email: manager.email, name: manager.name }] };
			},
		],
		[
			{
				id: "r6",
				type: "text",
				required: true,
				title: "Email для отправки приглашения",
				answers: slot("r6", "e", { type: "text", format: "email" }),
			},
			(c) => ({
				"r6-e":
					c.R.u() < 0.92
						? c.person.email
						: c.person.email.replace(WORK_DOMAIN, c.R.u() < 0.5 ? "@gmail.com" : "@yandex.ru"),
			}),
		],
		[
			{
				id: "r7",
				type: "text",
				required: false,
				title: "Вопрос спикерам",
				answers: slot("r7", "t", { type: "text" }),
			},
			textPool(
				"r7",
				[
					"Как убедить разработчиков писать документацию?",
					"Как мерить пользу документации?",
					"Какие инструменты вы используете для проверки ссылок?",
					"Как организовать ревью статей без бюрократии?",
					"Как переводить документацию и не потерять актуальность?",
					"С чего начать, если документации почти нет?",
					"Как вы боретесь с устаревшими статьями?",
					"Есть ли смысл в видеоинструкциях?",
				],
				0.27,
			),
		],
	],
});

const trainingForm = (): SurveyForm => ({
	id: "training-feedback",
	articleId: 104,
	title: "Оценка тренинга «Как писать понятные инструкции»",
	path: "Обучение / Тренинги",
	versionDays: [0],
	items: [
		[
			choiceQuestion("t1", "one", "Насколько полезным был тренинг?", [
				"Очень полезным",
				"Скорее полезным",
				"Затрудняюсь ответить",
				"Скорее бесполезным",
				"Бесполезным",
			]),
			(c) => pickOne(c, "t1", [pos(5 + 2 * c.e), 6, 1.6, pos(0.9 - 0.3 * c.e), 0.3]),
		],
		[
			choiceQuestion("t2", "many", "Что было наиболее полезным?", [
				"Разбор реальных примеров",
				"Практические задания",
				"Чек-лист понятной инструкции",
				"Ответы на вопросы",
			]),
			(c) => atLeastOne("t2", pickMany(c, "t2", [0.71, 0.55, 0.62, 0.28])),
		],
		[
			choiceQuestion("t3", "one", "Порекомендуете тренинг коллегам?", ["Да", "Нет"]),
			(c) => pickOne(c, "t3", [pos(6 + 2.5 * c.e + (c.chosen.has("t1-a") ? 3 : 0)), 1.3]),
		],
		[
			{
				id: "t4",
				type: "text",
				required: false,
				title: "Что добавить в программу?",
				answers: slot("t4", "t", { type: "text" }),
			},
			textPool(
				"t4",
				[
					"Больше практики на наших реальных статьях.",
					"Разбор типичных ошибок в скриншотах.",
					"Как писать для мобильных пользователей.",
					"Блок про структуру длинных регламентов.",
					"Домашнее задание с обратной связью.",
					"Шаблоны статей для разных случаев.",
					"Про тон и стиль: когда «вы», когда безлично.",
					"Короче теорию, больше упражнений.",
				],
				0.42,
			),
		],
	],
});

type ItemSim =
	| { kind: "multi"; a: number; bs: number[] }
	| { kind: "single"; a: number; b: number; w: number[]; trueKey?: number }
	| { kind: "fixed"; pk: number; w: number[] };

const single = (a: number, b: number, w: number[], trueKey?: number): ItemSim => ({ kind: "single", a, b, w, trueKey });
const fixed = (pk: number, w: number[]): ItemSim => ({ kind: "fixed", pk, w });
const multi = (a: number, bs: number[]): ItemSim => ({ kind: "multi", a, bs });

type TestItem = readonly [title: string, options: string[], correct: number[], sim: ItemSim, showIf?: string[]];

const IB_ITEMS: TestItem[] = [
	[
		"Пришло письмо от «службы поддержки» с просьбой срочно подтвердить пароль по ссылке. Что делать?",
		[
			"Перейти по ссылке и проверить, настоящий ли сайт",
			"Ответить на письмо и уточнить детали",
			"Не переходить по ссылке и нажать «Сообщить о фишинге»",
			"Переслать письмо коллегам, чтобы предупредить их",
		],
		[2],
		single(2.0, -0.4, [0.45, 0.2, 0.1, 0.25]),
	],
	[
		"Какой адрес отправителя, скорее всего, поддельный?",
		["support@company.ru", "support@cornpany.ru", "noreply@company.ru", "hr-team@company.ru"],
		[1],
		single(1.9, 0.05, [0.25, 0.22, 0.33, 0.2]),
	],
	[
		"Коллега пишет в мессенджере от имени директора и просит срочно оплатить счёт. Ваши действия?",
		[
			"Оплатить — задача срочная",
			"Связаться с директором по известному номеру и уточнить",
			"Попросить прислать счёт на рабочую почту",
			"Переслать счёт в бухгалтерию",
		],
		[1],
		single(1.6, -0.45, [0.1, 0.1, 0.5, 0.3]),
	],
	[
		"Какие признаки указывают на фишинговое письмо? Выберите все подходящие.",
		[
			"Срочность и угрозы",
			"Адрес ссылки не совпадает с текстом",
			"Архив или HTML-файл во вложении от незнакомца",
			"Подпись с должностью и телефоном",
		],
		[0, 1, 2],
		multi(1.5, [-1.6, -0.3, -0.7]),
	],
	[
		"Какой пароль самый надёжный?",
		["Qwerty2026!", "Ivanov1985", "кот-пишет-письмо-луне-7", "P@ssw0rd"],
		[2],
		single(1.4, -0.45, [0.5, 0.1, 0.15, 0.25]),
	],
	[
		"Где хранить рабочие пароли?",
		[
			"В заметках на телефоне",
			"В корпоративном менеджере паролей",
			"На стикере у монитора",
			"В браузере на личном ноутбуке",
		],
		[1],
		single(1.0, -3.1, [0.35, 0.2, 0.15, 0.3]),
	],
	[
		"Что такое двухфакторная аутентификация?",
		[
			"Ввод двух паролей подряд",
			"Пароль плюс код из приложения или аппаратный ключ",
			"Вход с двух устройств одновременно",
			"Пароль, который меняют дважды в год",
		],
		[1],
		single(1.7, -0.4, [0.4, 0.15, 0.3, 0.15]),
	],
	[
		"Можно ли отправить выгрузку с персональными данными клиентов подрядчику на его личную почту?",
		[
			"Да, если подрядчик подписал NDA",
			"Нет, только через согласованный защищённый канал",
			"Да, если заархивировать файл с паролем",
			"Да, если в файле меньше 100 строк",
		],
		[1],
		single(1.8, 0.2, [0.3, 0.1, 0.5, 0.1]),
	],
	[
		"К какой категории относится внутренний регламент без персональных данных?",
		["Открытая информация", "Для внутреннего использования", "Конфиденциально", "Строго конфиденциально"],
		[1],
		fixed(0.35, [0.1, 0.2, 0.52, 0.18]),
	],
	[
		"Можно ли загружать рабочие документы в публичные ИИ-сервисы?",
		[
			"Да, если удалить имена",
			"Только в одобренные компанией сервисы и без конфиденциальных данных",
			"Да, в любые — это просто текст",
			"Нет, никогда и ни при каких условиях",
		],
		[1],
		single(1.6, 0.25, [0.35, 0.1, 0.15, 0.4]),
	],
	[
		"Незнакомец без пропуска просит придержать дверь в офис. Как поступить?",
		[
			"Пропустить — неудобно отказывать",
			"Вежливо попросить приложить пропуск или проводить на ресепшен",
			"Пропустить, если у него в руках коробки",
			"Сделать вид, что не заметили",
		],
		[1],
		single(2.2, -0.45, [0.35, 0.1, 0.4, 0.15]),
	],
	[
		"Вы отходите от рабочего места на пять минут. Что сделать?",
		["Ничего — пять минут недолго", "Заблокировать компьютер", "Выключить монитор", "Попросить соседа присмотреть"],
		[1],
		single(1.4, -0.65, [0.4, 0.1, 0.3, 0.2]),
	],
	[
		"Вы потеряли рабочий ноутбук. Что нужно сделать в первую очередь?",
		[
			"Сменить пароли от всех рабочих сервисов",
			"Написать заявление в полицию",
			"Сразу сообщить в службу ИБ, чтобы заблокировать устройство",
			"Подождать до завтра — вдруг найдётся",
		],
		[0],
		single(2.1, -0.35, [0.5, 0.2, 0.08, 0.22], 2),
	],
	[
		"Вы открыли вложение, и файлы на компьютере начали переименовываться. Ваше первое действие?",
		[
			"Перезагрузить компьютер",
			"Отключить компьютер от сети и сообщить в ИБ",
			"Запустить антивирус и продолжить работу",
			"Удалить подозрительное письмо",
		],
		[1],
		single(2.0, 0.1, [0.3, 0.1, 0.4, 0.2]),
	],
	[
		"Когда нужно сообщить в ИБ об утечке персональных данных?",
		[
			"До конца рабочего дня",
			"Сразу, как только обнаружили",
			"В течение 72 часов",
			"Только если ущерб подтверждён",
		],
		[1],
		single(1.7, 0.55, [0.3, 0.1, 0.45, 0.15]),
	],
	[
		"Вы перешли по ссылке из письма или ответили на него. Что сделать сразу после этого?",
		[
			"Ничего — вреда не было",
			"Сообщить в ИБ и сменить пароль",
			"Удалить письмо и забыть",
			"Перезагрузить компьютер",
		],
		[1],
		single(1.5, -0.2, [0.3, 0.1, 0.35, 0.25]),
		["ib-1-a", "ib-1-b", "ib-1-d"],
	],
];

const PORTAL_ITEMS: TestItem[] = [
	[
		"Как найти статью, если вы не знаете, в каком разделе она лежит?",
		[
			"Воспользоваться поиском по порталу",
			"Просмотреть все разделы по порядку",
			"Спросить в общем чате",
			"Написать автору портала",
		],
		[0],
		single(1.5, -1.6, [0.1, 0.4, 0.3, 0.2]),
	],
	[
		"Где посмотреть, кто и когда последний раз менял статью?",
		["В истории изменений статьи", "В комментариях к статье", "В настройках каталога", "Такой информации нет"],
		[0],
		single(1.6, -0.3, [0.1, 0.35, 0.35, 0.2]),
	],
	[
		"Как правильно сообщить об ошибке в статье? Выберите все подходящие варианты.",
		[
			"Оставить комментарий к фрагменту",
			"Написать ответственному за каталог",
			"Исправить самому без согласования",
			"Никому не говорить",
		],
		[0, 1],
		multi(1.4, [-1.2, 0.1]),
	],
	[
		"Что означает значок замка у каталога?",
		[
			"Доступ к каталогу ограничен",
			"Каталог удалён",
			"Каталог перенесён в архив",
			"Каталог открыт только для чтения",
		],
		[0],
		single(1.3, -0.8, [0.1, 0.1, 0.35, 0.45]),
	],
	[
		"Как поделиться ссылкой на конкретный раздел статьи?",
		[
			"Скопировать ссылку на заголовок раздела",
			"Скопировать адрес страницы и назвать раздел словами",
			"Сделать скриншот",
			"Выгрузить статью в PDF",
		],
		[0],
		single(1.7, 0.3, [0.1, 0.55, 0.2, 0.15]),
	],
	[
		"Можно ли читать портал без подключения к сети?",
		["Да, если каталог скачан в приложение", "Нет, никогда", "Да, в любом браузере", "Только через VPN"],
		[0],
		single(1.5, 0.6, [0.1, 0.45, 0.15, 0.3]),
	],
	[
		"Где хранятся черновики статей до публикации?",
		["В отдельной ветке", "В корзине", "На компьютере автора", "В почте"],
		[0],
		single(1.6, 0.4, [0.1, 0.15, 0.6, 0.15]),
	],
	[
		"Как узнавать об изменениях в важной статье?",
		[
			"Подписаться на уведомления в статье",
			"Добавить статью в закладки браузера",
			"Попросить автора писать о каждом изменении",
			"Никак",
		],
		[0],
		single(1.4, -0.5, [0.1, 0.45, 0.3, 0.15]),
	],
];

type TestForm = {
	id: string;
	articleId: number;
	title: string;
	path: string;
	questions: QuizStoredQuestion[];
	sims: Map<string, ItemSim>;
	textQuestion: { id: string; pool: string[] } | null;
	threshold: number;
	canRetake: boolean;
	versionDays: number[];
};

const testForm = (
	id: string,
	articleId: number,
	title: string,
	path: string,
	items: TestItem[],
	extraText: { title: string; pool: string[] } | null,
	threshold: number,
	canRetake: boolean,
	versionDays: number[],
): TestForm => {
	const questions: QuizStoredQuestion[] = items.map(([text, options, correct, sim, showIf], i) => {
		const qid = `${id}-${i + 1}`;
		return {
			id: qid,
			type: sim.kind === "multi" ? "many" : "one",
			required: true,
			title: text,
			showIf,
			answers: opts(qid, options, correct),
		};
	});
	const sims = new Map(items.map(([, , , sim], i) => [`${id}-${i + 1}`, sim]));
	let textQuestion: TestForm["textQuestion"] = null;
	if (extraText) {
		const qid = `${id}-${items.length + 1}`;
		questions.push({
			id: qid,
			type: "text",
			required: false,
			title: extraText.title,
			answers: slot(qid, "t", { type: "text" }),
		});
		textQuestion = { id: qid, pool: extraText.pool };
	}
	return { id, articleId, title, path, questions, sims, textQuestion, threshold, canRetake, versionDays };
};

const ibForm = (): TestForm =>
	testForm(
		"ib",
		101,
		"Аттестация по информационной безопасности",
		"Обучение / Информационная безопасность",
		IB_ITEMS,
		{
			title: "Что в курсе было сложным или непонятным?",
			pool: [
				"Классификация документов — непонятно, где граница между категориями.",
				"Вопрос про потерянный ноутбук: кажется, правильный ответ другой.",
				"Мало примеров фишинговых писем.",
				"Хотелось бы видео вместо длинного текста.",
				"Не понял, какие ИИ-сервисы считаются одобренными.",
				"Всё понятно, спасибо.",
				"Слишком много теории про пароли.",
				"Где найти регламент, на который ссылается курс?",
				"В вопросе про категории документов два варианта выглядят верными.",
				"Хорошо бы разбор ошибок сразу после теста.",
			],
		},
		12,
		true,
		[0, 15, 24],
	);

const portalTestForm = (): TestForm =>
	testForm(
		"portal-test",
		105,
		"Проверка знаний: как работать с порталом документации",
		"Обучение / Онбординг",
		PORTAL_ITEMS,
		null,
		6,
		false,
		[0],
	);

const toQuestionMap = (questions: QuizStoredQuestion[]): Map<string, Question> =>
	new Map(
		questions.map((q) => [
			q.id,
			{
				...q,
				answers: Object.fromEntries(
					q.answers.map((a) => [a.id, { ...a, type: a.type ?? (q.type === "many" ? "checkbox" : "radio") }]),
				),
			},
		]),
	);

const clientResult = (questions: Map<string, Question>, answers: CheckAnswer[], countOfCorrectAnswers?: number) => {
	const visible = restrictToVisible(questions, answers);
	return getQuizResult(visible.questions, visible.answers, { countOfCorrectAnswers });
};

const simulateTest = (form: TestForm, cfg: DayCurve & { seed: number; n: number; shift: number }): Submission[] => {
	const R = makeRand(cfg.seed);
	const dayW = dayWeights(cfg);
	const people = R.shuffle(DIRECTORY).slice(0, cfg.n);
	const choiceQuestions = form.questions.filter((q) => form.sims.has(q.id));
	const questionMap = toQuestionMap(form.questions);
	const threshold = form.threshold || choiceQuestions.length;
	const subs: Submission[] = [];

	people.forEach((person, idx) => {
		const Rp = makeRand(cfg.seed * 31 + idx * 7919);
		const theta = cfg.shift + Rp.n();
		const roll = Rp.u();
		const mode = roll < 0.016 ? "random" : roll < 0.03 ? "leak" : "normal";
		const day1 = Rp.windex(dayW);
		const uRetake = Rp.u();
		const uGap = Rp.u();

		const run = (bonus: number, day: number): Submission => {
			const answers: CheckAnswer[] = [];
			const chosen = new Set<string>();
			for (const q of choiceQuestions) {
				const sim = form.sims.get(q.id);
				if (!sim) continue;
				const key = q.answers.flatMap((a, j) => (a.correct ? [j] : []));
				if (!isVisibleBy(q.showIf, chosen)) {
					if (Rp.u() < 0.2) answers.push({ questionId: q.id, answersIds: choose(q.id, key) });
					continue;
				}
				const th = theta + bonus + 0.25 * Rp.n();
				let picked: number[];
				if (sim.kind === "multi") {
					const us = q.answers.map(() => Rp.u());
					picked = q.answers
						.map((_, j) => {
							if (mode === "random") return us[j] < 0.5;
							if (mode === "leak") return key.includes(j) ? us[j] < 0.97 : us[j] < 0.03;
							if (key.includes(j)) return us[j] < sigmoid(sim.a * (th - sim.bs[key.indexOf(j)]));
							return us[j] < sigmoid(-1.1 - 0.9 * th);
						})
						.flatMap((v, j) => (v ? [j] : []));
					if (!picked.length) picked = [0];
				} else {
					const u1 = Rp.u();
					const u2 = Rp.u();
					let x = u2 * sim.w.reduce((a, b) => a + b, 0);
					let g = 0;
					for (; g < sim.w.length - 1; g++) {
						x -= sim.w[g];
						if (x <= 0) break;
					}
					const truth = sim.kind === "single" && sim.trueKey !== undefined ? sim.trueKey : key[0];
					const pk = sim.kind === "fixed" ? sim.pk : sigmoid(sim.a * (th - sim.b));
					picked =
						mode === "random"
							? [Math.floor(u2 * q.answers.length)]
							: mode === "leak"
								? [u1 < 0.94 ? key[0] : g]
								: [u1 < pk ? truth : g];
				}
				const stored = choose(q.id, picked);
				answers.push({ questionId: q.id, answersIds: stored });
				rememberChosen(chosen, stored);
			}
			const uText = Rp.u();
			const uPick = Rp.u();
			if (form.textQuestion && uText < 0.22) {
				answers.push({
					questionId: form.textQuestion.id,
					answersIds: {
						[`${form.textQuestion.id}-t`]:
							form.textQuestion.pool[Math.floor(uPick * form.textQuestion.pool.length)],
					},
				});
			}
			const sub = {
				email: person.email,
				at: atMinute(cfg.start, day, 9 * 60 + Math.floor(Rp.u() * 9 * 60)),
				answers,
				day,
			};
			subs.push(sub);
			return sub;
		};

		const first = run(0, day1);
		const firstScore = clientResult(questionMap, first.answers, form.threshold).countOfCorrectAnswers ?? 0;
		if (form.canRetake && firstScore < threshold && uRetake < 0.68)
			run(0.45, Math.min(cfg.days - 1, first.day + 1 + Math.floor(uGap * 5)));
	});
	return subs;
};

const simulateSurvey = (form: SurveyForm, cfg: DayCurve & { seed: number; n: number }): Submission[] => {
	const R = makeRand(cfg.seed);
	const dayW = dayWeights(cfg);
	const people = R.shuffle(DIRECTORY).slice(0, cfg.n);
	return people.map((person) => {
		const day = R.windex(dayW);
		const chosen = new Set<string>();
		const ctx: SurveyContext = { R, e: R.n(), person, date: dayAdd(cfg.start, day), chosen };
		const answers: CheckAnswer[] = [];
		for (const [question, sim] of form.items) {
			if (!isVisibleBy(question.showIf, chosen)) continue;
			const value = sim(ctx);
			if (!value || !Object.keys(value).length) continue;
			answers.push({ questionId: question.id, answersIds: value });
			rememberChosen(chosen, value);
		}
		return {
			email: person.email,
			at: atMinute(cfg.start, day, 8 * 60 + Math.floor(R.u() * 11 * 60)),
			answers,
			day,
		};
	});
};

type FormShape = {
	id: string;
	articleId: number;
	title: string;
	path: string;
	questions: QuizStoredQuestion[];
	versionDays: number[];
	settings: StoredQuizSettings;
};

const toDto = (form: FormShape, subs: Submission[], scoring: boolean): QuizFormAnswers => {
	const sorted = [...subs].sort((a, b) => a.at.getTime() - b.at.getTime());
	const questionMap = toQuestionMap(form.questions);
	const versionOf = (day: number) => form.versionDays.reduce((found, from, i) => (day >= from ? i : found), 0);
	const hashOf = (i: number) => `${form.id}-v${i + 1}`;

	const answers: QuizFormAnswerItem[] = numberAttempts(
		sorted.map((sub, i) => {
			const result = scoring ? clientResult(questionMap, sub.answers, form.settings.countOfCorrectAnswers) : null;
			return {
				id: i + 1,
				userMail: sub.email,
				createdAt: sub.at.toISOString(),
				hash: hashOf(versionOf(sub.day)),
				score: result ? (result.countOfCorrectAnswers ?? 0) : null,
				successful: result ? result.passed : null,
				threshold: form.settings.countOfCorrectAnswers || null,
				answers: sub.answers,
			};
		}),
	);

	const versions = form.versionDays.flatMap((_, i) => {
		const own = answers.filter((a) => a.hash === hashOf(i));
		return own.length
			? [
					{
						hash: hashOf(i),
						firstAnswerAt: own[0].createdAt,
						latestAt: own[own.length - 1].createdAt,
						questions: form.questions,
						settings: form.settings,
					},
				]
			: [];
	});
	return { versions, answers };
};

export type QuizFixtureId = "ib" | "portal-feedback" | "docday-registration" | "training-feedback" | "portal-test";

export type QuizFixture = {
	id: QuizFixtureId;
	articleId: number;
	title: string;
	path: string;
	mode: "test" | "survey";
	dto: QuizFormAnswers;
};

const surveyFixture = (
	id: QuizFixtureId,
	form: SurveyForm,
	cfg: DayCurve & { seed: number; n: number },
): QuizFixture => {
	const questions = form.items.map(([q]) => q);
	const dto = toDto({ ...form, questions, settings: { mode: "survey" } }, simulateSurvey(form, cfg), false);
	return { id, articleId: form.articleId, title: form.title, path: form.path, mode: "survey", dto };
};

const testFixture = (
	id: QuizFixtureId,
	form: TestForm,
	cfg: DayCurve & { seed: number; n: number; shift: number },
): QuizFixture => {
	const settings: StoredQuizSettings = {
		mode: "test",
		countOfCorrectAnswers: form.threshold,
		canRetake: form.canRetake,
	};
	const dto = toDto({ ...form, settings }, simulateTest(form, cfg), true);
	return { id, articleId: form.articleId, title: form.title, path: form.path, mode: "test", dto };
};

const BUILDERS: Record<QuizFixtureId, () => QuizFixture> = {
	ib: () =>
		testFixture("ib", ibForm(), {
			seed: 300926,
			start: new Date(Date.UTC(2026, 8, 1)),
			days: 30,
			n: 306,
			shift: 0.7,
			base: 7,
			launch: 34,
			decay: 2.2,
			rush: 7,
		}),
	"portal-feedback": () =>
		surveyFixture("portal-feedback", portalForm(), {
			seed: 150926,
			start: new Date(Date.UTC(2026, 8, 15)),
			days: 28,
			n: 640,
			base: 8,
			launch: 130,
			decay: 1.6,
			reminders: [7, 16],
		}),
	"docday-registration": () =>
		surveyFixture("docday-registration", docDayForm(), {
			seed: 51026,
			start: new Date(Date.UTC(2026, 9, 5)),
			days: 8,
			n: 236,
			base: 14,
			launch: 60,
			decay: 1.5,
			reminders: [5],
		}),
	"training-feedback": () =>
		surveyFixture("training-feedback", trainingForm(), {
			seed: 220926,
			start: new Date(Date.UTC(2026, 8, 22)),
			days: 12,
			n: 84,
			base: 1,
			launch: 30,
			decay: 1.2,
		}),
	"portal-test": () =>
		testFixture("portal-test", portalTestForm(), {
			seed: 10726,
			start: new Date(Date.UTC(2026, 6, 1)),
			days: 92,
			n: 148,
			shift: 0.5,
			base: 1.6,
			launch: 6,
			decay: 4,
		}),
};

export const QUIZ_FIXTURE_IDS = Object.keys(BUILDERS) as QuizFixtureId[];

const cache = new Map<QuizFixtureId, QuizFixture>();

export const getQuizFixture = (id: QuizFixtureId): QuizFixture => {
	const cached = cache.get(id);
	if (cached) return cached;
	const built = BUILDERS[id]();
	cache.set(id, built);
	return built;
};
