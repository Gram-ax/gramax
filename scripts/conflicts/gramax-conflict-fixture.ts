import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";

export type FixtureCommand = "seed" | "arm" | "advance" | "reset" | "status";

export interface FixtureOptions {
	/** Looked up on GitHub when no `remote` is given; with one, the fixture never asks who owns it. */
	repo?: string;
	catalog?: string;
	remote?: string;
}

interface ExecOptions {
	cwd?: string;
	env?: Record<string, string>;
	stdin?: string;
}

interface ExecResult {
	stdout: string;
	stderr: string;
	exitCode: number;
}

export interface FixtureIo {
	exec(args: string[], options?: ExecOptions): Promise<ExecResult>;
}

export interface FixtureStatus {
	articlePaths: string[];
	filePaths: string[];
	baseOid: string;
	incomingOid: string;
	round2Oid?: string;
	localOid?: string;
	remoteOid?: string;
	dirtyFiles?: string[];
}

export const FIXTURE_BRANCH = "gramax-conflict-repro";
/**
 * The version in the tag names. It has to move whenever the content below does: a tag of one version
 * pointing at two different trees means two catalogs that both claim to be the pinned fixture, and
 * nothing afterwards can say which one a tester armed. `fixtureDigest` is what holds this honest.
 */
export const FIXTURE_VERSION = "v14";
export const BASE_TAG = `gramax-conflict-base-${FIXTURE_VERSION}`;
export const INCOMING_TAG = `gramax-conflict-incoming-${FIXTURE_VERSION}`;
export const ROUND2_TAG = `gramax-conflict-round2-${FIXTURE_VERSION}`;
/** Every tag the fixture has ever pushed, whatever version it was. */
const FIXTURE_TAG_PATTERN = "refs/tags/gramax-conflict-*";

type ArticleSide = "base" | "mine" | "incoming" | "round2";

interface ArticleConflictText {
	base: string;
	mine: string;
	incoming: string;
	round2?: string;
}

export interface FixtureArticle {
	path: string;
	base: string;
	mine: string;
	incoming: string;
	round2: string;
	incomingPath?: string;
	incomingRemoved?: boolean;
	minePath?: string;
}

const createFixtureArticle = (
	path: string,
	template: string,
	conflicts: Record<string, ArticleConflictText>,
	incoming: { path?: string; removed?: boolean; minePath?: string } = {},
): FixtureArticle => {
	const render = (side: ArticleSide) =>
		Object.entries(conflicts).reduce((content, [name, variants]) => {
			const marker = `{{${name}}}`;
			if (!content.includes(marker)) throw new Error(`Missing ${marker} in ${path}`);
			return content.replace(marker, variants[side] ?? variants.incoming);
		}, template);

	return {
		base: render("base"),
		incoming: render("incoming"),
		incomingPath: incoming.path,
		incomingRemoved: incoming.removed,
		mine: render("mine"),
		minePath: incoming.minePath,
		path,
		round2: render("round2"),
	};
};

export const sidePath = (article: FixtureArticle, side: ArticleSide): string | null => {
	if (side === "base") return article.path;
	if (side === "mine") return article.minePath ?? article.path;
	if (article.incomingRemoved) return null;
	return article.incomingPath ?? article.path;
};

export const FIXTURE_ARTICLES = [
	createFixtureArticle(
		"collaboration/review-process.md",
		`---
order: {{review-order}}
title: Ревью изменений в документации
---

Ревью — последняя общая точка контроля перед тем, как документация дойдет до читателя. На нем подтверждают, что инструкции верны, понятны и согласованы с остальным каталогом.

## Подготовка к ревью

Прежде чем просить обратную связь, прочитайте статью от начала до конца и пройдите каждую процедуру в чистом рабочем окружении. Уберите черновые заметки, проверьте ссылки и убедитесь, что скриншоты соответствуют текущему интерфейсу.

{{review-window}}

Дайте ревьюеру достаточно контекста, чтобы оценить изменение. Объясните, кому адресована статья, какую задачу она решает и что изменилось в поведении продукта.

## Что проверяет ревьюер

Ревьюер смотрит на задачу читателя, а не на формулировки автора. Он проверяет предусловия, команды, ожидаемый результат и шаги восстановления.

- Начинайте с самого важного изменения в поведении.
- Держите термины согласованными с интерфейсом.
- Отделяйте обязательные шаги от необязательных советов.
- Отмечайте допущения, которые нельзя проверить локально.

Комментарий должен указывать на конкретный риск для читателя. Предложенная формулировка полезна тогда, когда она делает нужную правку однозначной.

## Завершение ревью

{{approval-rule}}

После одобрения автор закрывает оставшиеся обсуждения и делает последний просмотр. Если по ходу ревью изменилась реализация, повторите затронутую процедуру, а не полагайтесь на прежний результат.

Ревью закончено, когда другой человек может пройти статью без дополнительных объяснений автора.
`,
		{
			"review-order": {
				base: "2",
				incoming: "5",
				mine: "1",
			},
			"approval-rule": {
				base: "До публикации статьи нужно одно одобрение.",
				incoming:
					"Изменения в аутентификации, правах доступа и сроках хранения данных требуют двух одобрений. Остальным статьям по-прежнему хватает одного.",
				mine: "Статью можно публиковать после одного одобрения и закрытия всех блокирующих комментариев.",
			},
			"review-window": {
				base: "Просите ревью не позже чем за один рабочий день до планируемой публикации.",
				incoming:
					"Просите ревью не позже чем за два рабочих дня до публикации, чтобы продукт и поддержка успели ответить.",
				mine: "Просите ревью, как только процедура проходит целиком; формулировки можно править, пока собирается обратная связь.",
			},
		},
	),
	createFixtureArticle(
		"guides/publishing.md",
		`---
title: Публикация обновления документации
---

Публикация отправляет выбранные изменения каталога в общее хранилище. Читатель увидит результат после того, как хранилище примет коммит, а портал документации закончит пересборку.

## Перед публикацией

Откройте панель публикации и просмотрите каждую измененную статью. В сводке видны добавления, удаления и файлы, требующие внимания.

{{validation-policy}}

Просмотрите статьи с таблицами, диаграммами, блоками кода и встроенным содержимым. Такие элементы бывают корректным Markdown и при этом отображаются не так, как вы ожидали.

## Выбор изменений

Выбирайте только те изменения, которые относятся к одному обновлению для читателя. Если несвязанные правки уходят разными публикациями, историю проще читать, а откат — проще делать.

Пишите короткое сообщение о результате, а не о процессе редактирования. Полезное сообщение отвечает на вопрос, что изменилось для читателя.

1. Выберите статьи для публикации.
2. Просмотрите общий дифф.
3. Введите сообщение публикации.
4. Подтвердите целевую ветку.
5. Запустите публикацию.

Невыбранные локальные изменения Gramax оставляет в каталоге. Их можно править и опубликовать позже.

## Когда публикация завершилась

{{verification-window}}

Если портал не обновился, сначала проверьте состояние хранилища и результат сборки. Повторная публикация тех же файлов — крайняя мера: она добавляет шум, но не устраняет исходный сбой.

Заметную опечатку исправляйте точечной правкой. Вредное изменение откатывайте публикацией и разбирайтесь отдельной локальной правкой.
`,
		{
			"validation-policy": {
				base: "Устраните ошибки проверки до публикации. Предупреждения можно разобрать после нее.",
				incoming:
					"Устраните до публикации и ошибки проверки, и битые ссылки. Панель публикации блокирует и то, и другое.",
				mine: "Устраните ошибки проверки до публикации и запишите, почему оставшееся предупреждение безопасно принять.",
			},
			"verification-window": {
				base: "Проверьте портал в течение пятнадцати минут и убедитесь, что обновленные страницы доступны.",
				incoming:
					"Проверьте портал в течение пяти минут. Ответственный за релиз подтверждает навигацию, поиск и измененную процедуру.",
				mine: "Проверьте портал, когда придет уведомление о сборке, и посмотрите измененную статью на десктопной и мобильной ширине.",
			},
		},
	),
	createFixtureArticle(
		"guides/synchronization.md",
		`---
title: Синхронизация общего каталога
---

Синхронизация забирает изменения из хранилища в локальный каталог и отправляет туда зафиксированную локальную работу. Запускайте ее регулярно, чтобы правки и замечания других авторов приходили раньше, чем их станет трудно совмещать.

## Когда идет синхронизация

{{automatic-sync}}

Синхронизацию всегда можно запустить вручную из подвала каталога. Ручной запуск удобен перед ревью, перед публикацией и после того, как другой автор сказал, что важное изменение готово.

Gramax сначала запоминает локальные рабочие изменения, затем обновляет хранилище и после этого возвращает рабочую копию. Благодаря этому незаконченный текст остается редактируемым, пока хранилище переходит на самую свежую общую ревизию.

Индикатор ветки показывает, актуален ли каталог, есть ли локальные коммиты к публикации и не нужно ли вмешаться. Прежде чем закрывать приложение, дождитесь окончания текущей операции.

## Работа, пока правят другие

Держите каждое изменение в границах одной задачи читателя. Небольшие связные правки проще смотреть, и они реже пересекаются с работой в другой ветке.

- Синхронизируйтесь перед большой переработкой.
- Не меняйте заголовки только ради стиля, пока раздел правит другой автор.
- Публикуйте готовое, а не оставляйте его вперемешку с новой задачей.
- Предупреждайте коллег, когда идет перестройка структуры.

{{offline-behavior}}

Правки остаются в локальной рабочей копии, пока нет связи. Картинки и вложения держите внутри каталога, чтобы они попали в следующую публикацию.

## Что такое конфликт

Конфликт означает, что локальная версия и версия из хранилища изменили одно и то же место файла. Он не означает, что какая-то из версий неверна. Прочитайте обе в контексте окружающего раздела, прежде чем выбирать результат.

Пока конфликты не решены, статья остается редактируемой. Можно продолжать писать, переходить между блоками конфликта и вернуться к решению позже. Публикация остается заблокированной, пока не решен каждый конфликт.

{{conflict-resolution}}

После решения конфликта перечитайте раздел целиком. Два по отдельности верных предложения рядом могут повторять друг друга или обещать противоположное.

## Проверка результата

Когда синхронизация закончится, посмотрите индикатор ветки и откройте панель публикации. Убедитесь, что на месте ожидаемые файлы и что в набор изменений не попала посторонняя статья.

Просмотрите статьи с решенными конфликтами. Затем запустите синхронизацию еще раз и убедитесь, что локальная ветка и общее хранилище сошлись.
`,
		{
			"automatic-sync": {
				base: "По умолчанию Gramax синхронизирует каталог каждые десять минут, пока приложение открыто.",
				incoming: "Gramax синхронизируется при открытии каталога и каждые пять минут, пока приложение активно.",
				mine: "Gramax синхронизируется при открытии каталога и каждый раз, когда вы возвращаетесь в приложение после работы офлайн.",
			},
			"conflict-resolution": {
				base: "Решайте конфликты до того, как продолжите другие изменения каталога.",
				incoming:
					"Решайте конфликты прямо в статье. Панель конфликта позволяет оставить текущий текст или принять версию из хранилища.",
				mine: "Отмечайте конфликты для разбора и решайте их до публикации, не прерывая несвязанную работу над текстом.",
			},
			"offline-behavior": {
				base: "Когда сети нет, синхронизация останавливается, и ее нужно запустить заново вручную.",
				incoming:
					"Когда сети нет, Gramax повторяет попытки сам, с растущими интервалами, и показывает время следующей.",
				mine: "Когда сети нет, Gramax ставит синхронизацию на паузу и продолжает сам, как только связь вернется.",
			},
		},
	),
	createFixtureArticle(
		"operations/backup-and-recovery.md",
		`---
title: Резервные копии и восстановление каталогов документации
---

Основная история каталога — это git-хранилище, но отдельная резервная копия защищает работу от удаления хранилища, ошибок с доступами и сбоев во внешнем хранении.

## Что копировать

Копируйте каталог целиком: статьи, картинки, настройки и служебные данные хранилища. Копия без скрытых файлов может содержать свежий текст, но истории в ней не хватит для надежного восстановления.

{{backup-frequency}}

Храните копии отдельно от рабочего хранилища. Например, хранилище и его копия не должны зависеть от одной учетной записи или одного физического диска.

Шифруйте архивы с закрытой документацией. Доступ к копиям живет по тем же правилам, что и доступ к исходному каталогу.

## Проверка восстановления

Копия полезна только тогда, когда из нее можно восстановиться. Проверяйте восстановление на временной машине или в отдельной папке, не трогая рабочий каталог.

1. Восстановите самый свежий полный архив.
2. Откройте каталог и посмотрите несколько статей и картинок.
3. Проверьте текущую ветку и недавнюю историю.
4. По возможности синхронизируйтесь с тестовым хранилищем.
5. Запишите время восстановления и все ручные правки.

Повторяйте проверку после смены места хранения, настроек шифрования или структуры хранилища.

## Что делать при потере данных

{{recovery-order}}

Сохраните поврежденный каталог до конца разбора. В его журналах и объектах хранилища может лежать работа, которой нет в последней копии.

После восстановления сравните восстановленную ветку с хранилищем и только потом публикуйте. Опишите инцидент и поправьте процедуру копирования, если ожидаемого файла не оказалось.
`,
		{
			"backup-frequency": {
				base: "Делайте полную копию раз в неделю и храните ее тридцать дней.",
				incoming: "Делайте полную копию каждый день и храните ежедневные копии девяносто дней.",
				mine: "Делайте полную копию после каждого релиза и храните ежемесячные копии год.",
			},
			"recovery-order": {
				base: "Восстановите последнюю копию, затем подключите каталог обратно к его хранилищу.",
				incoming:
					"Сначала отключите публикацию, восстановите последнюю проверенную копию и только после проверки накатите более поздние коммиты хранилища.",
				mine: "Сначала склонируйте хранилище, затем восстановите только те локальные файлы, которых нет в его истории.",
			},
		},
	),
	createFixtureArticle(
		"guides/conflict-kinds.md",
		`---
title: Виды конфликтов
---

Эта статья существует для того, чтобы все формы, которые дает слияние, были видны в одном месте.
Текст между случаями намеренно не тронут ни одной из сторон: именно по нему слияние выравнивает
два документа.

## Одна сторона удаляет то, что другая переписала

{{deletion-vs-edit}}

Ни один из исходов нельзя применить сам по себе, не выбросив решение другой стороны, поэтому
спрашивают читателя.

## Обе стороны пишут в один и тот же промежуток

{{same-gap}}

У двух абзацев, добавленных в одно место, нет порядка, который слияние могло бы вывести, поэтому
выбирает читатель.

## Обе стороны правят одинаково

{{identical-edit}}

Одинаковый исход с обеих сторон применяется один раз, и ничего не спрашивается.

## Соседние абзацы

{{adjacent}}

Области собираются из целых блоков, поэтому правки в соседних абзацах складываются в один вопрос,
а не в два.

## Таблица

{{table-cells}}

Таблица — один блок, поэтому две ячейки, которые правили разные стороны, составляют один спор.
Это известное ограничение областей уровня блока, а не задуманный ответ.

## Список

{{list-items}}

Список — один блок по той же причине.

## Блок свойств

Конфликт может быть и целиком над статьей, в ее свойствах. Такому виду отведена своя статья,
*Свойства в конфликте*, потому что в теле его нечем показать, и еще одна — *Дежурство*, где
хранилище удалило весь блок, а не правило его.
`,
		{
			adjacent: {
				base: "Первый сосед говорит одно.\n\nВторой сосед говорит другое.",
				incoming: "Первый сосед говорит одно.\n\nВторой сосед, переписанный хранилищем.",
				mine: "Первый сосед, переписанный мной.\n\nВторой сосед говорит другое.",
			},
			"deletion-vs-edit": {
				base: "Об этом абзаце сейчас заспорят.",
				incoming: "Этот абзац, переписанный хранилищем.",
				mine: "",
			},
			"identical-edit": {
				base: "Обе стороны исправят это предложение одинаково.",
				incoming: "Обе стороны исправили это предложение одинаково.",
				mine: "Обе стороны исправили это предложение одинаково.",
			},
			"list-items": {
				base: "- Первый пункт\n- Второй пункт\n- Третий пункт",
				incoming: "- Первый пункт\n- Второй пункт\n- Третий пункт, из хранилища",
				mine: "- Первый пункт, мой\n- Второй пункт\n- Третий пункт",
			},
			"same-gap": {
				base: "Абзац, после которого есть промежуток.",
				incoming: "Абзац, после которого есть промежуток.\n\nЗаметка, которую в промежуток положило хранилище.",
				mine: "Абзац, после которого есть промежуток.\n\nЗаметка, которую в промежуток положил я.",
			},
			"table-cells": {
				base: "| Шаг | Ответственный |\n| --- | --- |\n| Ревью | Ведущий документации |\n| Публикация | Ответственный за релиз |",
				incoming:
					"| Шаг | Ответственный |\n| --- | --- |\n| Ревью | Ведущий документации |\n| Публикация | Ответственный за релиз, из хранилища |",
				mine: "| Шаг | Ответственный |\n| --- | --- |\n| Ревью | Ведущий документации, мой |\n| Публикация | Ответственный за релиз |",
			},
		},
	),
	createFixtureArticle(
		"guides/article-properties.md",
		`---
title: {{property-title}}
description: {{property-description}}
tags:
{{property-tags}}
---

Конфликт в блоке свойств — единственный вид, которому нечего показать в теле статьи. Git пишет
маркеры внутрь блока, и блок перестает читаться всем, что читает свойства, поэтому слияние
разбирает его по ключам, и в файле остается блок, который разбирается.

Тело этой статьи с обеих сторон намеренно одинаковое: все, о чем они спорят, находится выше.

## Чего тут ждать

Заголовок в споре — обе стороны переименовали статью — и ждет решения под хлебными крошками.
Описание пришло только из хранилища и применилось без вопроса. Теги для их автора — множество,
поэтому запись, добавленная каждой стороной, просто стоит на месте, обе сразу.

Публикация заблокирована, пока заголовок не решен, а сама статья все это время редактируется.
`,
		{
			"property-description": {
				base: "Как выглядит конфликт в свойствах.",
				incoming: "Как выглядит конфликт в свойствах, описано хранилищем.",
				mine: "Как выглядит конфликт в свойствах.",
			},
			"property-tags": {
				base: "  - свойства",
				incoming: "  - свойства\n  - хранилище",
				mine: "  - свойства\n  - мое",
			},
			"property-title": {
				base: "Свойства в конфликте",
				incoming: "Свойства в конфликте, переименовано хранилищем",
				mine: "Свойства в конфликте, переименовано мной",
			},
		},
	),
	createFixtureArticle(
		"operations/on-call.md",
		`{{on-call-properties}}Дежурный автор отвечает на вопросы по опубликованной документации и чинит то, что читатель не может
обойти. Смена недельная, передача в понедельник утром.

## Во время смены

Записывайте каждый вопрос, на который ушло больше пары минут: это кратчайший путь к статье, которой
не хватает. Чините в смену то, что чинится, остальное передавайте дальше вместе со словами самого
читателя.

## Передача смены

Скажите, что осталось открытым, что опубликовали за смену и на что смотреть следующему. Передача,
в которой написано только «ничего не было», стоит следующей смене тех же вопросов.
`,
		{
			"on-call-properties": {
				// The repository takes the whole block away, which makes git wrap it instead of
				// splitting it — the shape where a block that cannot be read is not a block that is empty.
				base: "---\norder: 3\ntitle: Дежурство\n---\n\n",
				incoming: "",
				mine: "---\norder: 3\ntitle: Дежурство, переименовано мной\n---\n\n",
			},
		},
	),
	createFixtureArticle(
		"operations/retiring-articles.md",
		`---
order: 5
title: Вывод статьи из обращения
---

Статья, которая больше не совпадает с продуктом, хуже отсутствующей: она отвечает читателю тем, что когда-то было правдой. Вывести ее из обращения — решение про читателей, а не про файлы.

## Перед тем как убрать

{{retirement-rule}}

Посмотрите, что сюда ссылается и откуда приходят читатели. Страница, на которую ведет ответ поддержки, не может просто исчезнуть.

## Зачем здесь эта статья

Хранилище удалило ее, пока ее правили здесь. Внутри текста указать не на что — git оставляет локальную версию целой и без пометок, — поэтому вопрос охватывает статью целиком: оставить ее или отпустить, и тогда при публикации изменений она уйдет из каталога.
`,
		{
			"retirement-rule": {
				base: "Выводите статью из обращения, когда описанная в ней возможность недоступна уже один релиз.",
				incoming: "Выводите статью из обращения, когда описанная в ней возможность недоступна уже один релиз.",
				mine: "Выводите статью из обращения, когда описанная в ней возможность недоступна уже один релиз, и напишите в заметках о релизе, куда читателю идти вместо нее, — мое.",
			},
		},
		{ removed: true },
	),
	createFixtureArticle(
		"guides/catalog-structure.md",
		`---
order: 6
title: Как устроен каталог
---

Папки каталога — первое, по чему читатель ориентируется, поэтому они следуют задачам, с которыми к нему приходят, а не устройству команды.

## Где место статьи

{{placement-rule}}

Статья, которой нашлось бы два места, принадлежит тому, куда читатель заглянет первым; во втором остается ссылка.

## Зачем здесь эта статья

Хранилище переместило ее, пока ее правили здесь, и решать ничего не нужно: перемещение применяется, сделанная здесь правка уезжает за ним на новое место, а метка рядом с хлебными крошками говорит, откуда статья пришла.
`,
		{
			"placement-rule": {
				base: "Руководства описывают повторяющийся сценарий работы; статьи по эксплуатации — как поддерживать работоспособность самого каталога.",
				incoming:
					"Руководства описывают повторяющийся сценарий работы; статьи по эксплуатации — как поддерживать работоспособность самого каталога.",
				mine: "Руководства описывают повторяющийся сценарий работы; статьи по эксплуатации — как поддерживать работоспособность самого каталога, а чек-лист лежит рядом с задачей, которой служит, — мое.",
			},
		},
		{ path: "operations/catalog-structure.md" },
	),
	createFixtureArticle(
		"overview.md",
		`---
title: Рабочее пространство документации команды
---

Этот каталог объясняет, как команда пишет, рецензирует, публикует и поддерживает документацию продукта. Он адресован авторам, ревьюерам, специалистам поддержки и ответственным за релизы — всем, кто вместе отвечает за то, чтобы читатель получал верные указания.

## Как устроен каталог

Руководства описывают повторяющиеся сценарии работы вроде синхронизации и публикации. Статьи о совместной работе задают обязанности на ревью, статьи по эксплуатации — поддержку и восстановление.

{{ownership}}

Каждая статья должна обозначать свою аудиторию через задачу, которую объясняет. Прямые инструкции и наблюдаемый результат лучше, чем подробности внутренней реализации.

## Ежедневная работа

{{incoming-only}}

- Проверьте поведение в текущей сборке продукта.
- Обновляйте инструкции и сопровождающие материалы вместе.
- Посмотрите результат на обычных размерах окна.
- Просите другого человека посмотреть то, что меняет решения пользователя.

{{mine-only}}

## Как сохранять доверие к информации

{{stale-content}}

Если процедуру проверить нельзя, напишите об ограничении и назначьте ответственного. Не держите сомнительные инструкции только потому, что они уже написаны.

{{round-two}}

## Где получить помощь

Если синхронизация или публикация не прошла, сохраните подробности ошибки и не повторяйте разрушительные шаги. Загляните в соответствующее руководство, затем напишите владельцу каталога, указав путь статьи и операцию, которая не удалась.
`,
		{
			"round-two": {
				base: "История хранилища помогает понять, почему решение было принято, но сама статья должна быть самодостаточной. Читателю не нужен журнал коммитов, чтобы выполнить свою задачу.",
				incoming:
					"История хранилища помогает понять, почему решение было принято, но сама статья должна быть самодостаточной. Читателю не нужен журнал коммитов, чтобы выполнить свою задачу.",
				mine: "История хранилища помогает понять, почему решение было принято, но сама статья должна быть самодостаточной. Читателю не нужен журнал коммитов, чтобы выполнить свою задачу.",
				round2: "История хранилища помогает понять, почему решение было принято, но сама статья должна быть самодостаточной. Читателю никогда не должен понадобиться журнал коммитов, чтобы закончить задачу, которая перед ним.",
			},
			"incoming-only": {
				base: "Начните с синхронизации каталога. Откройте статью по своей задаче, посмотрите недавние изменения и держите правку в границах одного результата.",
				incoming:
					"Начните с синхронизации каталога. Откройте статью по своей задаче, убедитесь, что поведение все еще совпадает с продуктом, и держите правку в границах одного результата.",
				mine: "Начните с синхронизации каталога. Откройте статью по своей задаче, посмотрите недавние изменения и держите правку в границах одного результата.",
			},
			"mine-only": {
				base: "Публикуйте законченную работу с сообщением о том, что увидит читатель. Несвязанные черновики оставляйте невыбранными, до следующей публикации.",
				incoming:
					"Публикуйте законченную работу с сообщением о том, что увидит читатель. Несвязанные черновики оставляйте невыбранными, до следующей публикации.",
				mine: "Публикуйте законченную работу с сообщением о том, что читатель теперь может сделать. Несвязанные черновики оставляйте невыбранными, до следующей публикации.",
			},
			ownership: {
				base: "Ведущий документации пересматривает структуру каталога в конце каждого квартала.",
				incoming:
					"У каждой области продукта есть названный владелец документации, который раз в месяц пересматривает ее навигацию и полноту.",
				mine: "Владельцы статей пересматривают свои разделы перед каждым релизом продукта и сообщают ведущему документации о пробелах.",
			},
			"stale-content": {
				base: "Пересматривайте статьи дважды в год и убирайте в архив инструкции для неподдерживаемых версий продукта.",
				incoming:
					"Каталог показывает статьи, которые не проверяли девяносто дней, чтобы владельцы успели пересмотреть их до того, как они начнут вводить в заблуждение.",
				mine: "Пересматривайте статьи с высокой посещаемостью раз в квартал, остальные — когда меняется их область продукта.",
			},
		},
	),
	createFixtureArticle(
		"guides/installation-environments.md",
		`---
title: Среды установки
---

{{install-intro}}

<tabs>
  <tab name="Облако">
    {{cloud-prepare}}

    Дальше всё делает мастер установки.
  </tab>
  <tab name="Сервер">
    Подготовьте машину и диск.

    Дальше установка идёт пакетами.
  </tab>
</tabs>

Проверьте результат на тестовом каталоге, прежде чем переносить настройки в рабочий.
`,
		{
			"install-intro": {
				base: "Установка описана по средам выполнения.",
				incoming: "Установка описана для двух сред: облака и сервера.",
				mine: "Установка описана по средам выполнения, начиная с облака.",
			},
			"cloud-prepare": {
				base: "Подготовьте учётную запись и права.",
				incoming: "Подготовьте учётную запись с правами администратора.",
				mine: "Подготовьте учётную запись, права и платёжные данные.",
			},
		},
	),
	{
		base: `---
title: Окна обновления
---

Обновления различаются по среде выполнения.

<tabs>
  <tab name="Облако">
    Облако обновляется автоматически.

    Расписание задаёт команда эксплуатации.
  </tab>
  <tab name="Сервер">
    Сервер обновляют вручную.

    Окно обновления согласуют заранее.
  </tab>
</tabs>

Проверьте журнал обновлений после каждого окна.
`,
		incoming: `---
title: Окна обновления
---

Обновления различаются по среде выполнения.

<tabs>
  <tab name="Облако">
    Облако обновляется автоматически.

Остальные среды описаны в отдельной статье про эксплуатацию.

Проверьте журнал обновлений после каждого окна.
`,
		mine: `---
title: Окна обновления
---

Обновления различаются по среде выполнения.

<tabs>
  <tab name="Облако">
    Облако обновляется автоматически.

    Расписание задаёт дежурный, и оно же попадает в отчёт.
  </tab>
  <tab name="Сервер">
    Сервер обновляют вручную.

    Окно обновления согласуют за неделю.
  </tab>
</tabs>

Проверьте журнал обновлений после каждого окна.
`,
		path: "guides/update-windows.md",
		round2: `---
title: Окна обновления
---

Обновления различаются по среде выполнения.

<tabs>
  <tab name="Облако">
    Облако обновляется автоматически.

Остальные среды описаны в отдельной статье про эксплуатацию.

Проверьте журнал обновлений после каждого окна и сверьте его с отчётом дежурного.
`,
	},
	createFixtureArticle(
		"space/ai-open-source/_index.md",
		`---
order: 13
title: ИИ-функции
{{aliases}}---

Вы можете включить для пространства ИИ-функции, с их помощью можно:

{{abilities}}

## Как подключить

ИИ-функции работают на стороне сервиса: разворачивать контейнеры и подключать модели не нужно.
`,
		{
			abilities: {
				base: "-  **Написать текст с нуля**. Например, если не удается придумать структуру статьи.\n\n-  **Сделать транскрипцию речи в текст**. Это может быть запись звонка.",
				incoming:
					"-  **Написать текст с нуля**. Например, если не удается придумать структуру статьи.\n\n-  **Сделать транскрипцию речи в текст**. Это может быть запись звонка.",
				mine: "- **Написать текст с нуля**. Например, если не удается придумать структуру статьи.\n- **Сделать транскрипцию речи в текст**. Это может быть запись звонка.",
			},
			aliases: {
				base: "",
				incoming: 'aliases:\n  - path: space/ai-open-source\n    moved: "2026-10-21T13:39:41Z"\n',
				mine: 'aliases:\n  - path: space/ai-open-source\n    moved: "2026-10-21T13:39:41Z"\n',
			},
		},
		{ minePath: "space/ai/_index.md", path: "space/ai/_index.md" },
	),
] satisfies FixtureArticle[];

/**
 * Everything outside the catalog tree. `.gitignore` has nowhere to put a conflict node and keeps the
 * merge editor as its way out; what a provider keeps in `.gramax` is answered in the provider, and
 * is here because the navigation never shows it.
 */
export const FIXTURE_FILES = [
	{
		base: "*.tmp\n",
		incoming: "*.tmp\n*.log\n",
		mine: "*.tmp\n*.bak\n",
		path: ".gitignore",
		round2: "*.tmp\n*.log\n",
	},
	{
		base: `---
title: Окно релиза
---

Релиз выкатывают в среду, между 10:00 и 12:00 по Москве.
`,
		incoming: `---
title: Окно релиза
---

Релиз выкатывают в четверг, между 10:00 и 12:00 по Москве.
`,
		mine: `---
title: Окно релиза
---

Релиз выкатывают во вторник, между 10:00 и 12:00 по Москве.
`,
		path: ".gramax/fragments/release-window.md",
		round2: `---
title: Окно релиза
---

Релиз выкатывают в четверг, между 10:00 и 11:00 по Москве.
`,
	},
	{
		base: `---
title: Отчёт об инциденте
---

## Что произошло

## Что сделали

## Что меняем
`,
		incoming: `---
title: Отчёт об инциденте
---

## Что произошло

## Как заметили

## Что сделали

## Что меняем
`,
		mine: `---
title: Отчёт об инциденте
---

## Что произошло

## Кого это задело

## Что сделали

## Что меняем
`,
		path: ".gramax/templates/incident-report.md",
		round2: `---
title: Отчёт об инциденте
---

## Что произошло

## Как заметили

## Что сделали

## Что меняем

## Срок пересмотра
`,
	},
	{
		base: `---
title: Проверка перед релизом
author: Марина Орлова <marina.orlova@gram.ax>
date: 2026-10-01T09:00:00.000Z
---

Прогнать smoke-тесты на стенде и свериться с отчётом дежурного.
`,
		incoming: `---
title: Проверка перед релизом
author: Марина Орлова <marina.orlova@gram.ax>
date: 2026-10-01T09:00:00.000Z
---

Прогнать smoke-тесты на стенде, свериться с отчётом дежурного и записать время выкатки.
`,
		mine: `---
title: Проверка перед релизом
author: Марина Орлова <marina.orlova@gram.ax>
date: 2026-10-01T09:00:00.000Z
---

Прогнать smoke-тесты на стенде и приложить ссылку на прогон.
`,
		path: ".gramax/inbox/release-check.md",
		round2: `---
title: Проверка перед релизом
author: Марина Орлова <marina.orlova@gram.ax>
date: 2026-10-01T09:00:00.000Z
---

Прогнать smoke-тесты на стенде, свериться с отчётом дежурного и записать время выкатки в журнал.
`,
	},
] satisfies FixtureArticle[];

const ARTICLE_PATHS = FIXTURE_ARTICLES.map(({ path }) => path);
const FILE_PATHS = FIXTURE_FILES.map(({ path }) => path);

/** What an armed catalog reports: an article the reader moved shows as a deletion and a new file. */
export const ARMED_DIRTY_FILES = [...FIXTURE_FILES, ...FIXTURE_ARTICLES].flatMap((article) => {
	const minePath = sidePath(article, "mine");
	return minePath === article.path ? [` M ${article.path}`] : [` D ${article.path}`, `?? ${minePath}`];
});

export type CommittedSide = Exclude<ArticleSide, "mine">;

export const FIXTURE_AUTHORS = {
	alina: { email: "alina.guseva@gram.ax", name: "Алина Гусева" },
	denis: { email: "denis.koltsov@gram.ax", name: "Денис Кольцов" },
	marina: { email: "marina.orlova@gram.ax", name: "Марина Орлова" },
	sergey: { email: "sergey.volkov@gram.ax", name: "Сергей Волков" },
} satisfies Record<string, { email: string; name: string }>;

export type FixtureAuthor = keyof typeof FIXTURE_AUTHORS;

export interface FixtureCommit {
	author: FixtureAuthor;
	/**
	 * Fixed, and months apart from its neighbours: the conflict window tells the reader how long ago
	 * the change was made, and dates a day apart all read the same. Not generated — the tags are
	 * pinned to these objects, and a date that moves is a different commit on every run.
	 */
	date: string;
	message: string;
	/** Paths this commit moves to their incoming side; everything else stays where the step before left it. */
	paths: string[];
}

/**
 * The incoming side is a pull, not a commit.
 *
 * Every conflict names whoever wrote it, and the only way to see that work is for the incoming
 * range to hold several people's commits — one commit per person, each advancing its own paths.
 */
export const INCOMING_COMMITS = [
	{
		author: "denis",
		date: "2026-09-29T14:40:00+00:00",
		message: "Руководства: ревью, публикация и синхронизация",
		paths: ["collaboration/review-process.md", "guides/publishing.md", "guides/synchronization.md"],
	},
	{
		author: "alina",
		date: "2026-08-11T10:05:00+00:00",
		message: "Эксплуатация: резервные копии, дежурство и вывод из обращения",
		paths: [
			"operations/backup-and-recovery.md",
			"operations/on-call.md",
			"operations/retiring-articles.md",
			".gitignore",
		],
	},
	{
		author: "sergey",
		date: "2026-10-05T18:23:00+00:00",
		message: "Обзор каталога и то, на что он указывает",
		paths: [
			"guides/conflict-kinds.md",
			"guides/article-properties.md",
			"guides/catalog-structure.md",
			"overview.md",
			"guides/installation-environments.md",
			"guides/update-windows.md",
			"space/ai-open-source/_index.md",
		],
	},
	{
		author: "marina",
		date: "2026-09-16T11:30:00+00:00",
		message: "Фрагмент и шаблон, которые правили обе стороны",
		paths: [
			".gramax/fragments/release-window.md",
			".gramax/templates/incident-report.md",
			".gramax/inbox/release-check.md",
		],
	},
] satisfies FixtureCommit[];

/** The handout rebuilds these same commits in shell: a message or a date apart is an object apart. */
export const BASE_COMMIT = {
	author: "marina",
	date: "2026-03-17T09:12:00+00:00",
	message: "Фикстура конфликтов Gramax: основа",
} satisfies Omit<FixtureCommit, "paths">;

/** The second round arrives last, long after the pull the first one came in. */
export const ROUND2_COMMIT = {
	author: "marina",
	date: "2026-10-06T08:47:00+00:00",
	message: "Фикстура конфликтов Gramax: второй раунд",
} satisfies Omit<FixtureCommit, "paths">;

export const gitEnvFor = ({ author, date }: Pick<FixtureCommit, "author" | "date">) => {
	const { email, name } = FIXTURE_AUTHORS[author];
	return {
		GIT_AUTHOR_DATE: date,
		GIT_AUTHOR_EMAIL: email,
		GIT_AUTHOR_NAME: name,
		GIT_COMMITTER_DATE: date,
		GIT_COMMITTER_EMAIL: email,
		GIT_COMMITTER_NAME: name,
	};
};

/**
 * Everything the pushed objects are made of, as one hash.
 *
 * Its test pins it beside `FIXTURE_VERSION`, so content that moves without the version failing the
 * suite is not a thing that can happen quietly.
 */
export const fixtureDigest = (): string =>
	createHash("sha256")
		.update(
			JSON.stringify([
				FIXTURE_ARTICLES,
				FIXTURE_FILES,
				FIXTURE_AUTHORS,
				BASE_COMMIT,
				INCOMING_COMMITS,
				ROUND2_COMMIT,
			]),
		)
		.digest("hex")
		.slice(0, 16);

/** Every path the fixture writes must belong to exactly one incoming commit, or a side goes missing. */
export const assertIncomingCoverage = () => {
	const covered = INCOMING_COMMITS.flatMap((commit) => commit.paths);
	const all = [...ARTICLE_PATHS, ...FILE_PATHS];
	const missing = all.filter((path) => !covered.includes(path));
	const unknown = covered.filter((path) => !all.includes(path));
	if (missing.length || unknown.length) {
		throw new Error(`Incoming commits cover the wrong paths: missing ${missing}, unknown ${unknown}`);
	}
};

/** What each path is written from in a given incoming step: its own side once the step reaches it. */
export const sideAtStep = (step: number) => {
	const advanced = new Set(INCOMING_COMMITS.slice(0, step + 1).flatMap((commit) => commit.paths));
	return (path: string): CommittedSide => (advanced.has(path) ? "incoming" : "base");
};

export const defaultIo: FixtureIo = {
	async exec(args, options = {}) {
		const process = Bun.spawn(args, {
			cwd: options.cwd,
			env: { ...globalThis.process.env, ...options.env },
			stdin: options.stdin === undefined ? "ignore" : new Blob([options.stdin]),
			stdout: "pipe",
			stderr: "pipe",
		});
		const [stdout, stderr, exitCode] = await Promise.all([
			new Response(process.stdout).text(),
			new Response(process.stderr).text(),
			process.exited,
		]);
		return { exitCode, stderr, stdout };
	},
};

const execute = async (io: FixtureIo, args: string[], options?: ExecOptions) => {
	const result = await io.exec(args, options);
	if (result.exitCode !== 0) {
		throw new Error(`${args[0]} ${args[1] ?? ""} failed: ${result.stderr.trim() || "unknown error"}`);
	}
	return result.stdout.trimEnd();
};

const git = (io: FixtureIo, args: string[], options?: ExecOptions) => execute(io, ["git", ...args], options);

const remoteOid = async (io: FixtureIo, remote: string, ref: string) => {
	const output = await git(io, ["ls-remote", remote, ref]);
	return output ? output.split(/\s+/)[0] : undefined;
};

/**
 * Every commit the fixture itself has ever put on this remote.
 *
 * A branch or a catalog standing on one of them is a fixture the versions moved on without, not
 * somebody else's work: it is re-seeded in place. Matching only the version before this one asked
 * whoever had an older copy to delete the branch by hand, which GitHub refuses to do for the
 * repository's default branch.
 */
const fixtureTagOids = async (io: FixtureIo, remote: string) => {
	const output = await git(io, ["ls-remote", "--tags", remote, FIXTURE_TAG_PATTERN]);
	return output
		.split("\n")
		.map((line) => line.split(/\s+/)[0])
		.filter(Boolean);
};

const createFixtureCommits = async (io: FixtureIo) => {
	const directory = await mkdtemp(join(tmpdir(), "gramax-conflict-objects-"));
	try {
		await git(io, ["init", "--quiet"], { cwd: directory });
		const createCommit = async (
			sideOf: (path: string) => CommittedSide,
			commit: Omit<FixtureCommit, "paths">,
			parent?: string,
		) => {
			// Written from an empty tree every time: a side that drops an article or puts it somewhere
			// else has to leave the old path behind, and `git add --all` only sees that as a deletion
			// when the file is gone from the disk.
			for (const entry of await readdir(directory)) {
				if (entry !== ".git") await rm(join(directory, entry), { force: true, recursive: true });
			}
			for (const article of [...FIXTURE_ARTICLES, ...FIXTURE_FILES]) {
				const side = sideOf(article.path);
				const path = sidePath(article, side);
				if (!path) continue;
				const file = join(directory, path);
				await mkdir(dirname(file), { recursive: true });
				await writeFile(file, article[side]);
			}
			await git(io, ["add", "--all"], { cwd: directory });
			const tree = await git(io, ["write-tree"], { cwd: directory });
			const args = ["commit-tree", tree];
			if (parent) args.push("-p", parent);
			return git(io, args, {
				cwd: directory,
				env: gitEnvFor(commit),
				stdin: `${commit.message}\n`,
			});
		};

		assertIncomingCoverage();
		const baseOid = await createCommit(() => "base", BASE_COMMIT);
		let incomingOid = baseOid;
		for (const [step, commit] of INCOMING_COMMITS.entries()) {
			incomingOid = await createCommit(sideAtStep(step), commit, incomingOid);
		}
		const round2Oid = await createCommit(() => "round2", ROUND2_COMMIT, incomingOid);
		return { baseOid, incomingOid, objectDirectory: directory, round2Oid };
	} catch (error) {
		await rm(directory, { force: true, recursive: true });
		throw error;
	}
};

const normalizeLocalRemote = (remote: string) => {
	if (remote.includes("://") || remote.startsWith("git@")) return remote.replace(/\.git$/, "");
	return resolve(remote);
};

const resolveRemote = async (io: FixtureIo, options: FixtureOptions) => {
	if (options.remote) return options.remote;
	const output = await execute(io, ["gh", "repo", "view", options.repo!, "--json", "nameWithOwner,sshUrl,url"]);
	const metadata = JSON.parse(output) as { nameWithOwner: string; url: string };
	if (metadata.nameWithOwner.toLowerCase() !== options.repo.toLowerCase()) {
		throw new Error(`GitHub resolved ${metadata.nameWithOwner}, expected ${options.repo}`);
	}
	return metadata.url;
};

const assertFixtureRef = (name: string, actual: string | undefined, expected: string) => {
	if (actual && actual !== expected) throw new Error(`${name} points at an unexpected object`);
};

const pushRef = async (
	io: FixtureIo,
	remote: string,
	objectDirectory: string,
	targetOid: string,
	ref: string,
	currentOid?: string,
) => {
	const args = ["push"];
	if (currentOid) args.push(`--force-with-lease=${ref}:${currentOid}`);
	args.push(remote, `${targetOid}:${ref}`);
	await git(io, args, { cwd: objectDirectory });
};

const seed = async (io: FixtureIo, remote: string, fixture: Awaited<ReturnType<typeof createFixtureCommits>>) => {
	const baseRef = `refs/tags/${BASE_TAG}`;
	const incomingRef = `refs/tags/${INCOMING_TAG}`;
	const round2Ref = `refs/tags/${ROUND2_TAG}`;
	const branchRef = `refs/heads/${FIXTURE_BRANCH}`;
	const [baseTagOid, incomingTagOid, branchOid, knownTagOids] = await Promise.all([
		remoteOid(io, remote, baseRef),
		remoteOid(io, remote, incomingRef),
		remoteOid(io, remote, branchRef),
		fixtureTagOids(io, remote),
	]);

	assertFixtureRef(BASE_TAG, baseTagOid, fixture.baseOid);
	assertFixtureRef(INCOMING_TAG, incomingTagOid, fixture.incomingOid);
	const knownBranchOids = [fixture.baseOid, fixture.incomingOid, fixture.round2Oid, ...knownTagOids];
	if (branchOid && !knownBranchOids.includes(branchOid)) {
		throw new Error(`${FIXTURE_BRANCH} points at an unexpected remote object`);
	}

	if (!baseTagOid) await pushRef(io, remote, fixture.objectDirectory, fixture.baseOid, baseRef);
	if (!incomingTagOid) await pushRef(io, remote, fixture.objectDirectory, fixture.incomingOid, incomingRef);
	if (!(await remoteOid(io, remote, round2Ref))) {
		await pushRef(io, remote, fixture.objectDirectory, fixture.round2Oid, round2Ref);
	}
	if (branchOid !== fixture.baseOid) {
		await pushRef(io, remote, fixture.objectDirectory, fixture.baseOid, branchRef, branchOid);
	}
};

const requireCatalog = (catalog?: string) => {
	if (!catalog) throw new Error("--catalog is required for this command");
	if (!isAbsolute(catalog)) throw new Error("--catalog must be an absolute path");
	return catalog;
};

const verifyCatalog = async (io: FixtureIo, catalog: string, expectedRemote: string) => {
	const [inside, branch, origin] = await Promise.all([
		git(io, ["rev-parse", "--is-inside-work-tree"], { cwd: catalog }),
		git(io, ["branch", "--show-current"], { cwd: catalog }),
		git(io, ["remote", "get-url", "origin"], { cwd: catalog }),
	]);
	if (inside !== "true") throw new Error("Catalog is not a git work tree");
	if (branch !== FIXTURE_BRANCH) throw new Error(`Catalog must be on ${FIXTURE_BRANCH}`);
	if (normalizeLocalRemote(origin) !== normalizeLocalRemote(expectedRemote)) {
		throw new Error("Catalog origin does not match the requested remote");
	}
};

const getDirtyFiles = async (io: FixtureIo, catalog: string) => {
	const output = await git(io, ["status", "--porcelain", "--untracked-files=all"], { cwd: catalog });
	return output ? output.split("\n") : [];
};

const assertKnownLocalHead = (localOid: string, knownOids: Array<string | undefined>) => {
	if (!knownOids.includes(localOid)) throw new Error("Catalog HEAD is not a fixture commit");
};

const refreshRemoteTrackingBranch = (io: FixtureIo, catalog: string) =>
	git(io, ["fetch", "--no-tags", "origin", `+refs/heads/${FIXTURE_BRANCH}:refs/remotes/origin/${FIXTURE_BRANCH}`], {
		cwd: catalog,
	});

const clearFixtureRuntimeState = async (io: FixtureIo, catalog: string) => {
	await git(io, ["stash", "clear"], { cwd: catalog });
	const gitDirectory = await git(io, ["rev-parse", "--absolute-git-dir"], { cwd: catalog });
	await rm(join(resolve(gitDirectory), "gramax"), { force: true, recursive: true });
};

export const runGithubConflictFixture = async (
	command: FixtureCommand,
	options: FixtureOptions,
	io: FixtureIo = defaultIo,
): Promise<FixtureStatus> => {
	if (!options.remote && !options.repo) throw new Error("--repo or --remote is required");
	if (options.repo && !/^[\w.-]+\/[\w.-]+$/.test(options.repo)) throw new Error("--repo must be owner/repo");
	const remote = await resolveRemote(io, options);
	const fixture = await createFixtureCommits(io);
	try {
		if (command === "seed") {
			await seed(io, remote, fixture);
			return {
				articlePaths: ARTICLE_PATHS,
				baseOid: fixture.baseOid,
				filePaths: FILE_PATHS,
				incomingOid: fixture.incomingOid,
			};
		}

		const catalog = requireCatalog(options.catalog);
		await verifyCatalog(io, catalog, remote);
		const branchRef = `refs/heads/${FIXTURE_BRANCH}`;
		const [currentRemoteOid, localOid, dirtyFiles] = await Promise.all([
			remoteOid(io, remote, branchRef),
			git(io, ["rev-parse", "HEAD"], { cwd: catalog }),
			getDirtyFiles(io, catalog),
		]);
		const [baseTagOid, incomingTagOid, knownTagOids] = await Promise.all([
			remoteOid(io, remote, `refs/tags/${BASE_TAG}`),
			remoteOid(io, remote, `refs/tags/${INCOMING_TAG}`),
			fixtureTagOids(io, remote),
		]);
		if (!baseTagOid || !incomingTagOid) throw new Error("Remote is missing fixture refs; run seed first");
		assertFixtureRef(BASE_TAG, baseTagOid, fixture.baseOid);
		assertFixtureRef(INCOMING_TAG, incomingTagOid, fixture.incomingOid);

		if (command === "status") {
			return {
				articlePaths: ARTICLE_PATHS,
				baseOid: fixture.baseOid,
				dirtyFiles,
				filePaths: FILE_PATHS,
				incomingOid: fixture.incomingOid,
				localOid,
				remoteOid: currentRemoteOid,
				round2Oid: fixture.round2Oid,
			};
		}

		if (command === "advance") {
			if (currentRemoteOid !== fixture.incomingOid) {
				throw new Error("advance expects the remote to sit at the first incoming commit; run arm first");
			}
			await pushRef(io, remote, fixture.objectDirectory, fixture.round2Oid, branchRef, currentRemoteOid);
			await refreshRemoteTrackingBranch(io, catalog);
			return {
				articlePaths: ARTICLE_PATHS,
				baseOid: fixture.baseOid,
				dirtyFiles,
				filePaths: FILE_PATHS,
				incomingOid: fixture.incomingOid,
				localOid,
				remoteOid: fixture.round2Oid,
				round2Oid: fixture.round2Oid,
			};
		}

		assertKnownLocalHead(localOid, [fixture.baseOid, fixture.incomingOid, ...knownTagOids]);
		if (![fixture.baseOid, fixture.incomingOid, fixture.round2Oid].includes(currentRemoteOid)) {
			throw new Error(`${FIXTURE_BRANCH} has an unexpected remote tip`);
		}

		await refreshRemoteTrackingBranch(io, catalog);
		await git(io, ["reset", "--hard", fixture.baseOid], { cwd: catalog });
		await git(io, ["clean", "-fd"], { cwd: catalog });
		await clearFixtureRuntimeState(io, catalog);
		if (command === "arm") {
			for (const article of [...FIXTURE_ARTICLES, ...FIXTURE_FILES]) {
				const minePath = sidePath(article, "mine");
				if (minePath !== article.path) await rm(join(catalog, article.path), { force: true });
				await mkdir(dirname(join(catalog, minePath)), { recursive: true });
				await writeFile(join(catalog, minePath), article.mine);
			}
			if (currentRemoteOid === fixture.baseOid) {
				await pushRef(io, remote, fixture.objectDirectory, fixture.incomingOid, branchRef, currentRemoteOid);
			}
			await refreshRemoteTrackingBranch(io, catalog);
			return {
				articlePaths: ARTICLE_PATHS,
				baseOid: fixture.baseOid,
				dirtyFiles: ARMED_DIRTY_FILES,
				filePaths: FILE_PATHS,
				incomingOid: fixture.incomingOid,
				localOid: fixture.baseOid,
				remoteOid: fixture.incomingOid,
			};
		}

		if (currentRemoteOid !== fixture.baseOid) {
			await pushRef(io, remote, fixture.objectDirectory, fixture.baseOid, branchRef, currentRemoteOid);
		}
		await refreshRemoteTrackingBranch(io, catalog);
		return {
			articlePaths: ARTICLE_PATHS,
			baseOid: fixture.baseOid,
			dirtyFiles: [],
			filePaths: FILE_PATHS,
			incomingOid: fixture.incomingOid,
			localOid: fixture.baseOid,
			remoteOid: fixture.baseOid,
		};
	} finally {
		await rm(fixture.objectDirectory, { force: true, recursive: true });
	}
};

const parseCli = (args: string[]) => {
	const command = args[0] as FixtureCommand | undefined;
	if (!command || !["seed", "arm", "advance", "reset", "status"].includes(command)) {
		throw new Error("Command must be seed, arm, advance, status, or reset");
	}
	const options: FixtureOptions = {};
	for (let index = 1; index < args.length; index += 2) {
		const flag = args[index];
		const value = args[index + 1];
		if (!value) throw new Error(`${flag} requires a value`);
		if (flag === "--repo") options.repo = value;
		else if (flag === "--catalog") options.catalog = value;
		else if (flag === "--remote") options.remote = value;
		else throw new Error(`Unknown option ${flag}`);
	}
	return { command, options };
};

if (require.main === module) {
	void (async () => {
		try {
			const { command, options } = parseCli(process.argv.slice(2));
			const status = await runGithubConflictFixture(command, options);
			process.stdout.write(`${JSON.stringify(status, null, 2)}\n`);
		} catch (error) {
			process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
			process.exitCode = 1;
		}
	})();
}
