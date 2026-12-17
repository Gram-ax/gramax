import { toFormData } from "@ext/enterprise/components/admin/settings/quiz/analytics/formData";
import type { FormData } from "@ext/enterprise/components/admin/settings/quiz/analytics/types";
import type {
	QuizFormAnswers,
	QuizStoredQuestion,
} from "@ext/enterprise/components/admin/settings/quiz/types/QuizComponentTypes";
import { numberAttempts } from "./numberAttempts";

const option = (id: string, title: string) => ({ id, title, correct: null });
const valueField = (id: string) => [{ id, title: "", correct: null }];

const ALL_TYPES_QUESTIONS: QuizStoredQuestion[] = [
	{
		id: "c1",
		title: "Как вы пользуетесь порталом?",
		type: "one",
		answers: [option("c1-a", "Каждый день"), option("c1-b", "Раз в неделю"), option("c1-c", "Редко")],
	},
	{
		id: "c2",
		title: "Что мешает пользоваться чаще?",
		type: "many",
		showIf: ["c1-b", "c1-c"],
		answers: [option("c2-a", "Не хватает времени"), option("c2-b", "Неудобный поиск"), option("c2-c", "Другое")],
	},
	{
		id: "n1",
		title: "Сколько минут вы ищете документ?",
		type: "number",
		min: 0,
		max: 60,
		answers: valueField("n1-v"),
	},
	{
		id: "n2",
		title: "Насколько вы довольны скоростью?",
		type: "slider",
		min: 0,
		max: 100,
		answers: valueField("n2-v"),
	},
	{ id: "s1", title: "Оцените удобство", type: "scale", min: 1, max: 5, answers: valueField("s1-v") },
	{ id: "s2", title: "Порекомендуете коллеге?", type: "rating", min: 1, max: 5, answers: valueField("s2-v") },
	{
		id: "r1",
		title: "Расставьте разделы по важности",
		type: "ranking",
		answers: [
			option("r1-a", "Поиск"),
			option("r1-b", "Навигация"),
			option("r1-c", "Редактор"),
			option("r1-d", "Экспорт"),
		],
	},
	{
		id: "m1",
		title: "Оцените каждый раздел",
		type: "matrix",
		notApplicable: true,
		columns: [
			{ id: "m1-bad", title: "Плохо" },
			{ id: "m1-ok", title: "Нормально" },
			{ id: "m1-good", title: "Хорошо" },
		],
		answers: [option("m1-a", "Поиск"), option("m1-b", "Навигация"), option("m1-c", "Редактор")],
	},
	{ id: "d1", title: "Когда вам удобно провести обучение?", type: "date", answers: valueField("d1-v") },
	{
		id: "u1",
		title: "Кого вы чаще всего просите о помощи?",
		type: "user",
		multiple: true,
		answers: valueField("u1-v"),
	},
	{ id: "t1", title: "Что бы вы улучшили?", type: "text", answers: valueField("t1-v") },
];

const COLLEAGUES = [
	{ email: "ivanov@example.com", name: "Иван Иванов" },
	{ email: "petrova@example.com", name: "Мария Петрова" },
	{ email: "sidorov@example.com", name: "Пётр Сидоров" },
];

const IMPROVEMENTS = ["Быстрее искать", "Тёмная тема", "Больше шаблонов", "Мобильная версия"];

const allTypesAnswers = (count: number): QuizFormAnswers["answers"] =>
	numberAttempts(
		Array.from({ length: count }, (_, i) => {
			const frequency = i % 3;
			const answers = [
				{ questionId: "c1", answersIds: { [["c1-a", "c1-b", "c1-c"][frequency]]: true } },
				{ questionId: "n1", answersIds: { "n1-v": (i * 7) % 45 } },
				{ questionId: "n2", answersIds: { "n2-v": 30 + ((i * 13) % 70) } },
				{ questionId: "s1", answersIds: { "s1-v": 1 + ((i * 5) % 5) } },
				{ questionId: "s2", answersIds: { "s2-v": 3 + (i % 3) } },
				{
					questionId: "r1",
					answersIds: {
						"r1-a": 1 + (i % 4),
						"r1-b": 1 + ((i + 1) % 4),
						"r1-c": 1 + ((i + 2) % 4),
						"r1-d": 1 + ((i + 3) % 4),
					},
				},
				{
					questionId: "m1",
					answersIds: {
						"m1-a": ["m1-bad", "m1-ok", "m1-good"][i % 3],
						"m1-b": ["m1-good", "m1-ok"][i % 2],
						"m1-c": i % 5 ? "m1-ok" : "n/a",
					},
				},
				{
					questionId: "d1",
					answersIds: {
						"d1-v": `2026-11-${String(1 + (i % 6)).padStart(2, "0")}/2026-11-${String(2 + (i % 6) + (i % 3)).padStart(2, "0")}`,
					},
				},
				{
					questionId: "u1",
					answersIds: { "u1-v": [COLLEAGUES[i % 3], COLLEAGUES[(i * 2) % 3]].slice(0, 1 + (i % 2)) },
				},
				{ questionId: "t1", answersIds: { "t1-v": IMPROVEMENTS[i % 4] } },
				...(frequency ? [{ questionId: "c2", answersIds: { [["c2-a", "c2-b", "c2-c"][i % 3]]: true } }] : []),
			];
			return {
				id: i + 1,
				userMail: `user${i % 40}@example.com`,
				createdAt: new Date(Date.UTC(2026, 9, 1 + (i % 10), 9 + (i % 8))).toISOString(),
				hash: "all-types-v1",
				score: null,
				successful: null,
				threshold: null,
				answers,
			};
		}),
	);

export const allQuestionTypesForm = (count: number): FormData =>
	toFormData(900, {
		versions: [
			{
				hash: "all-types-v1",
				firstAnswerAt: new Date(Date.UTC(2026, 9, 1)).toISOString(),
				latestAt: new Date(Date.UTC(2026, 9, 10)).toISOString(),
				questions: ALL_TYPES_QUESTIONS,
				settings: { mode: "survey" },
			},
		],
		answers: allTypesAnswers(count),
	});
