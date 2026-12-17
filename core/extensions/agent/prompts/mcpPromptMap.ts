import { agentConfig } from "../core/agentConfig";

const parameterDescriptions = {
	catalogName: "Имя каталога из списка list_catalogs.",
	itemPath: `Адрес узла внутри каталога (без catalogName). Статья — guides/setup, раздел — guides/ (хвостовой слэш). Хвостовой слэш — тип узла, а не оформление: без него это статья, и дочерних у неё быть не может, пока она не сконвертирована в раздел. Корень — пустая строка. Без .md и _index.md. Для скилла — @skills/<имя>. Для фрагмента каталога — ${agentConfig.fragmentPrefix}/<id>. Определения свойств каталога — ${agentConfig.propertiesItemPath}.`,
	depth: "Необязательно: сколько уровней вложенности вернуть. Без параметра — всё дерево. Строка с … в конце — у узла есть вложенные, они не показаны.",
	attachmentItemPath:
		"Источник: @resources/r<n> — файл статьи (itemPath из files), @attachments/a<n> — вложение из блока прикрепленных файлов, или http(s) URL.",
	attachmentItemPathReadOnly: "Файл статьи: @resources/r<n> (itemPath из files).",
	fromLine:
		"Необязательно: номер первой строки фрагмента, нумерация с 1. Без fromLine и toLine документ читается целиком. Только fromLine — от этой строки до конца документа. fromLine вместе с toLine — точный диапазон. Бери число из поля line в результатах поиска; если строка заранее не известна, читай по headingId, а не подбирай диапазон. Нельзя передавать вместе с headingId.",
	toLine: "Необязательно: номер последней строки фрагмента, включительно. Допустим только вместе с fromLine — toLine без fromLine это ошибка. Значение больше длины документа обрезается до последней строки. Нельзя передавать вместе с headingId.",
	regexQuery:
		"Необязательно: true — query разбирается как регулярное выражение JavaScript (шаблоны вида \\d{3}-\\d{2}, TODO|FIXME, ^## ). По умолчанию false — поиск по подстроке. Шаблон применяется ко всему тексту документа. Флаги заданы заранее и переопределить их нельзя: регистр не учитывается (i), ^ и $ — границы строки (m), точка через перевод строки НЕ переходит (s выключен). Групп инлайновых флагов (?i) (?m) (?s) в JavaScript не существует — такой шаблон вернёт ошибку; для многострочного шаблона пиши \\n или [\\s\\S] явно. Группа, внутри которой уже есть * или +, не может повторяться больше одного раза: (a+)+, (\\s*)* и (a+){2} вернут ошибку — такой шаблон может считаться часами. Внешний квантификатор обычно лишний: вместо (a+)+ пиши a+. В поле line указана строка, где совпадение начинается, в text — её текст. Если совпадение захватило несколько строк, в ответе есть ещё endLine и endText — строка, где совпадение заканчивается, и её текст: по ним видно, чем именно шаблон совпал на другом конце.",
	maxHits: `Необязательно: сколько документов вернуть в hits, по умолчанию ${agentConfig.searchHitsDefault}, не больше ${agentConfig.searchHitsMax}: большее значение урезается до ${agentConfig.searchHitsMax}.`,
	readRange:
		"Фрагмент читается двумя способами, вместе они не передаются. По смыслу — headingId: вернётся глава целиком, id бери из оглавления. По адресу — fromLine/toLine: номер строки бери из поля line в результатах поиска, в ответе будут fromLine, toLine и totalLines. Строку уже нашёл поиском — читай по ней, оглавление для этого не нужно.",
} as const;

const CHANGED_FRAGMENTS = `Если правка изменила фрагменты, в ответе есть changedFragments: адрес и title каждого фрагмента и usage — в скольких статьях (articles) и каталогах (catalogs) он стоит напрямую и теперь виден новый текст; статьи, где фрагмент виден только внутри другого фрагмента, в usage не входят. Сами статьи — search_catalogs с fragment. Файлы, скопированные или удалённые в тексте блока фрагмента, приходят в его записи в changedFragments (copiedFiles, deletedFiles), а не в общих полях ответа: адреса to в них — адреса внутри этого фрагмента.`;

const COPY_LINKS =
	"Чтобы вставить текст статьи или вложения, используй [описание](@copy/каталог/путь#L10-L14). Для вложения адрес после @copy/ — @attachments/a<n>. Номера строк возьми из read_catalog_item для статьи или read_document для вложения. Для всего тела статьи или текстового вложения используй диапазон от firstBodyLine до totalLines. Обе границы включительны. Ставь ссылку на отдельную строку в теле статьи и отделяй пустыми строками от соседнего текста. Для Markdown выбирай целые блоки. Frontmatter, комментарии и раскрытые общие фрагменты не копируются. Ссылка заменяется содержимым при записи. PDF и DOCX вставляются как текст. Служебные строки PDF пропускай при выборе диапазона.";
const FILES_IN_TEXT =
	"Файлы в тексте: в ссылке, картинке или пути тега можно сразу указать адрес файла любой статьи (@resources/r<n>) или вложения чата (@attachments/a<n>) — заранее копировать ничего не нужно. При записи файл чужой статьи или вложение копируется рядом с документом, и текст ссылается на копию. Скопированное приходит в ответе в copiedFiles: from — что указал ты, to — адрес копии; при следующем чтении документа файл будет под адресом to. Копии создаются до записи текста. При сбое записи с @copy инструмент удаляет созданные копии. При сбое обычной записи ошибка перечисляет уже созданные копии, при повторе указывай их адреса to. Файл, на который в тексте не осталось ни ссылки, ни картинки, ни пути в теге, после записи удаляется; удалённое приходит в deletedFiles. Ссылки на скиллы ставь только в ответе в чате, в тексте статей и скиллов их не бывает.";

const PDF_PAGE_HEADING = (page: number | string, total: number | string) => `# [PDF: страница ${page} из ${total}]`;
const PDF_PAGE_NO_TEXT = "[PDF: на странице нет текстового слоя]";

const PDF_PAGES = `PDF читается постранично: перед текстом каждой страницы стоит служебный заголовок ${PDF_PAGE_HEADING("N", "M")}, а у страницы без текста вместо текста стоит ${PDF_PAGE_NO_TEXT}. Эти строки в квадратных скобках добавляет Gramax, в самом PDF их нет: не цитируй их как содержимое и не переноси в статьи, используй только чтобы знать номер страницы. Сложная страница — без текстового слоя (скан), с таблицей, текст которой рассыпался на обрывки, со схемой, графиком или формой, или вопрос пользователя про то, как страница выглядит. Такие страницы разбери через recognize_image, если он есть в списке: передай PDF в attachmentItemPaths и номера нужных страниц в pages. Не разбирай весь документ подряд — только страницы, которые нужны для ответа.`;

export const MCP_PROMPT_MAP = {
	pdfPage: {
		heading: PDF_PAGE_HEADING,
		noText: PDF_PAGE_NO_TEXT,
	},
	fileAddress: {
		unknown:
			"Такого номера файла в этом чате нет. Номер файла статьи @resources/r<n> бери из files в ответе инструмента, номер вложения @attachments/a<n> — из блока прикрепленных файлов.",
		missing:
			"Файла больше нет — его удалили или переименовали. Для файла статьи перечитай документ через read_catalog_item и возьми актуальный адрес из files.",
		wrongPrefix:
			"Буква номера не совпадает с префиксом: a<n> — вложения чата, r<n> — файлы статей. Правильный адрес:",
		byName: "Файл адресуется только по номеру, не по имени. Возьми itemPath из files (файлы статей) или из блока прикрепленных файлов.",
		rawPath:
			"Это путь к файлу, а не адрес статьи. На файл ссылайся по номеру @resources/r<n> — возьми itemPath из files в ответе read_catalog_item, search_catalogs, get_files_navigation или search_files.",
	},
	linkTarget: {
		noCatalog:
			"Каталога с таким именем нет — ссылка никуда не ведёт. Имя каталога бери из list_catalogs или из ответов инструментов. Если это внешний сайт — пиши адрес со схемой: https://…",
		noItem: "В каталоге нет статьи или раздела по этому адресу — ссылка никуда не ведёт. Адрес бери из ответов get_navigation, search_catalogs или create_catalog_item и копируй как есть.",
	},
	drawio: {
		readOnly:
			"Схемы draw.io только для чтения: блок <drawio>…</drawio> верни без изменений, вместе с path. Новую схему draw.io создать или изменить существующую нельзя — скажи пользователю, что это делается в редакторе схемы.",
		noLabels:
			"[Отсутствие подписей не означает наличие картинки. Передавай в recognize_image только встроенные изображения; для надписей, превращённых в SVG-кривые, используй mode=visual-fallback только по явному запросу пользователя.]",
	},
	browserNavigate: {
		description:
			"Открыть URL и вернуть снимок страницы (url, title, accessibilityTree, isBottomReached) или вложение. Если адрес неясен и найдено несколько подходящих сайтов, спроси пользователя. После исключения для сертификата доступны только общедоступные страницы и файлы. Не отправляй этому сайту данные пользователя и не пытайся войти. При отказе или ошибке сообщи причину и ссылку, с которой работал.",
		input: {
			url: "Полный URL страницы, начиная с http:// или https://.",
		},
	},
	browserReadPage: {
		description:
			"Получить полный снимок текущей страницы в браузере агента: url, title, accessibilityTree, isBottomReached.",
		input: {},
	},
	browserReadElement: {
		description:
			"Прочитать один интерактивный элемент по elementId из текущего снимка страницы. Возвращает только payload этого элемента.",
		input: {
			elementId: "ID элемента из accessibilityTree.",
		},
	},
	browserClick: {
		description:
			"Кликнуть по интерактивному элементу в браузере агента по elementId и вернуть обновлённый полный снимок страницы после стабилизации.",
		input: {
			elementId: "ID элемента из accessibilityTree.",
		},
	},
	browserType: {
		description:
			"Ввести текст в поле ввода или выбрать значение элемента в браузере агента по elementId и вернуть обновлённый полный снимок страницы после стабилизации.",
		input: {
			elementId: "ID элемента из accessibilityTree.",
			text: "Текст для ввода или значение для выбора.",
		},
	},
	browserScroll: {
		description:
			"Прокрутить текущую страницу в браузере агента вниз и вернуть обновлённый полный снимок страницы после стабилизации.",
		input: {},
	},
	readDocument: {
		image: "Это изображение, read_document его не читает. Если в списке инструментов есть recognize_image — используй его. Если нет — сразу скажи пользователю, что распознавание изображений не настроено: не ищи файл другими инструментами и не описывай картинку по догадке.",
		description: `Прочитать документ по attachmentItemPath: @resources/r<n>, @attachments/a<n> или http(s) URL. Ответ: content — текст. Без headingId и без диапазона — весь файл; с headingId (chunk~1, section-chunk~1, …) — чанк. Не все типы файлов можно прочитать как текст. ${parameterDescriptions.readRange} ${PDF_PAGES}`,
		readOnlyDescription: `Прочитать файл статьи по attachmentItemPath (@resources/r<n> из files): текстовые файлы, таблицы (xlsx, xls, csv), документы (docx, pdf) и схемы draw.io. Ответ: content — текст. Без headingId и без диапазона — весь файл; с headingId (chunk~1, section-chunk~1, …) — чанк. Не все типы файлов можно прочитать как текст. ${parameterDescriptions.readRange}`,
		tooLarge: "Документ слишком большой. Возьми data.headings из этого ответа и повтори с более узким headingId.",
		rangeTooLarge:
			"Фрагмент слишком большой. Повтори с более узким диапазоном fromLine/toLine — длина документа в data.totalLines.",
		input: {
			attachmentItemPath: parameterDescriptions.attachmentItemPath,
			attachmentItemPathReadOnly: parameterDescriptions.attachmentItemPathReadOnly,
			headingId:
				"Необязательно: id чанка из data.headings — они приходят вместо content, если документ слишком большой (chunk~1, section-chunk~1, …). Без headingId — весь документ.",
			fromLine: parameterDescriptions.fromLine,
			toLine: parameterDescriptions.toLine,
		},
	},
	transcribeAudio: {
		description:
			"Транскрибация аудио или видео по attachmentItemPath через сервер Gramax. Транскрипт сохраняется во вложение. Ответ: attachmentItemPath — вложение с транскриптом, text — текст транскрипта, language — распознанный язык. С diarize транскрипт разбит на реплики «**Спикер N** [чч:мм:сс]» — номер спикера и время начала реплики; без diarize это сплошной текст без таймкодов. Номер спикера — не имя, имена не придумывай; называй человека по имени, только если оно прозвучало в записи или его назвал пользователь. Повторно транскрипт читай через read_document по attachmentItemPath, не транскрибируй заново.",
		input: {
			attachmentItemPath: `${parameterDescriptions.attachmentItemPath} Только аудио/видео.`,
			language:
				"Необязательно: язык речи в формате ISO-639-1 (ru, en, …). Укажи, если язык известен; без него язык определится автоматически.",
			diarize:
				"Необязательно: true — разделить речь по спикерам и проставить таймкоды реплик. Включай, когда задаче важно, кто и когда что сказал (протокол встречи, интервью, диалог, поиск момента в записи), или когда пользователь просит такой формат либо так оформлены его материалы. Для пересказа, конспекта или текста одного человека не включай. Если инструмент ответил, что разделение по спикерам не поддерживается, — повтори без diarize.",
			numSpeakers:
				"Необязательно: точное число спикеров, целое от 1. Указывай, только если оно точно известно — его назвал пользователь или оно очевидно из задачи; без него число определится автоматически. Учитывается только вместе с diarize: true.",
		},
		speaker: "Спикер",
	},
	recognizeImage: {
		description: `Получить текстовое описание изображений или страниц PDF от модели распознавания. Сам ты изображения не видишь: модель получит только картинки и prompt, без переписки. Описание сохраняется во вложение. Ответ: attachmentItemPath — вложение с описанием, text — текст описания. Для PDF ещё renderedPages — для каждой страницы page (номер) и attachmentItemPath (вложение с картинкой png): картинку страницы можно вставить в статью по этому адресу или распознать снова с другим prompt. Повторно описание читай через read_document по attachmentItemPath, не распознавай заново.`,
		readOnlyDescription:
			"Получить текстовое описание изображений из статей от модели распознавания. Сам ты изображения не видишь: модель получит только картинки и prompt, без переписки. Ответ: text — текст описания.",
		input: {
			attachmentItemPaths: `Список изображений (png, jpg, jpeg, gif, webp, svg — в том числе схемы draw.io), каждое до ${agentConfig.maxImageAttachmentMb} МБ, и не больше одного PDF. Всего не больше ${agentConfig.maxRecognizeImages} картинок, страница PDF считается за картинку. Каждый элемент — ${parameterDescriptions.attachmentItemPath.replace("Источник: ", "")}`,
			attachmentItemPathsReadOnly: `Список изображений из статей (png, jpg, jpeg, gif, webp, svg — в том числе схемы draw.io), каждое до ${agentConfig.maxImageAttachmentMb} МБ. Всего не больше ${agentConfig.maxRecognizeImages} картинок. Каждый элемент — @resources/r<n> (itemPath из files).`,
			prompt: "Что нужно узнать из изображений: вопрос или задание для модели распознавания со всем нужным контекстом. Пример: «Перепиши текст со скриншота дословно», «Сколько таблиц на схеме и как они связаны».",
			pages: `Необязательно: номера страниц PDF, нумерация с 1, только если в attachmentItemPaths есть PDF. Без pages разбирается весь PDF, но только если в нём не больше ${agentConfig.maxRecognizeImages} страниц; PDF длиннее без pages не отправляй — инструмент его отклонит. Номера бери из служебных заголовков ${PDF_PAGE_HEADING("N", "M")} в ответе read_document.`,
			mode: "Для draw.io: embedded-images (по умолчанию) распознаёт только реальные вложенные картинки; visual-fallback рендерит всю SVG-схему и допустим только по явному запросу или для текста, превращённого в кривые.",
		},
		imageList: (labels: string[]) =>
			`Изображения по порядку:\n${labels.map((label, index) => `${index + 1}. ${label}`).join("\n")}`,
		pdfPageLabel: (filename: string, page: number) => `${filename}, страница ${page}`,
	},
	textAttachment: {
		tooLarge:
			"Текст слишком большой для ответа и сохранён во вложение attachmentItemPath. Читай его через read_document по attachmentItemPath с headingId из data.headings.",
	},
	listCatalogs: {
		description:
			"Список каталогов Gramax. Ответ: список каталогов — name для аргумента catalogName, title и description, если оно заполнено: по ним видно, про что каталог.",
	},
	readCatalogItem: {
		description: `Прочитать узел каталога Gramax (статью или раздел). Без headingId и без диапазона — полный markdown. С headingId из get_catalog_item_headings — глава или её чанк (id вида section-chunk~1). Файлы в тексте — номера @resources/r<n>, их имена — в files (itemPath, originalFilename). У фрагмента в ответе есть usage — в скольких статьях (articles) и каталогах (catalogs) он стоит. ${parameterDescriptions.readRange}`,
		tooLarge: "Документ слишком большой. Возьми data.headings из этого ответа и повтори с более узким headingId.",
		rangeTooLarge:
			"Фрагмент слишком большой. Повтори с более узким диапазоном fromLine/toLine — длина документа в data.totalLines.",
		input: {
			catalogName: parameterDescriptions.catalogName,
			itemPath: parameterDescriptions.itemPath,
			headingId:
				"Необязательно: id заголовка из get_catalog_item_headings или из data.headings предыдущего ответа. Вернётся глава целиком, вместе с подзаголовками.",
			fromLine: parameterDescriptions.fromLine,
			toLine: parameterDescriptions.toLine,
		},
	},
	getCatalogItemHeadings: {
		description:
			'Иерархия заголовков и чанков больших секций в статье/разделе. Ответ: catalog, item, title и headings — текстовое дерево, по строке на заголовок в формате "Заголовок" [id]. id — для аргумента headingId у read_catalog_item. Строка, оканчивающаяся на …, имеет скрытых потомков: повтори вызов с большим depth. Большие главы без детей разбиваются на id-chunk~1, id-chunk~2; у больших глав с детьми — читай дочерние id.',
		noHeadings: "В документе нет заголовков — читай его целиком через read_catalog_item без headingId.",
		input: {
			catalogName: parameterDescriptions.catalogName,
			itemPath: parameterDescriptions.itemPath,
			depth: `${parameterDescriptions.depth} depth=1 — самые верхние заголовки (обычно H1), depth=2 — они и вложенные в них (H2).`,
		},
	},
	searchCatalogs: {
		description: `Поиск по статьям и разделам каталогов Gramax. Ответ: hits (catalogName, itemPath, title, matches) и hasMore — поле есть только когда выдано не всё — либо найдено больше maxHits, либо обход прерван по времени: повтори с большим maxHits или сузь запрос. matches — список совпадений вида { line, text }: line — номер строки, который можно передать в read_catalog_item как fromLine, text — сама строка; несколько вхождений в одной строке дают одно совпадение. Файлы в строках — номера @resources/r<n>, их имена — в files у хита (itemPath, originalFilename); поиск по имени файла находит строки с его номером. На документ совпадений не больше maxMatches; если в документе их больше, у хита есть moreMatches: true — тогда прочитай документ через read_catalog_item, а не повторяй поиск. Два режима. regex=false (по умолчанию) — находит и по части слова, прощает опечатки и неверную раскладку, учитывает словоформы. В query пиши ключевые слова, которые должны встретиться в тексте статьи, а не вопрос целиком; поддерживаются "точная фраза" в кавычках, -слово для исключения и +слово для обязательного. Если совпадение найдено по словоформе, а не буквально, у него line=null. regex=true — точный поиск по шаблону без учёта словоформ, ТРЕБУЕТ catalogName. Шаблон применяется к исходному тексту документа, а не к тому, что вернёт чтение: раскрытые диаграммы и текст комментариев в поиск не попадают, а ссылки видны в исходном виде. Если совпавшая строка при чтении выглядит иначе, у совпадения будет line=null. Совпадение внутри блока фрагмента помечено полем fragment — адресом этого фрагмента. При regex=true фрагменты каталога ищутся и сами по себе: их хиты — с itemPath ${agentConfig.fragmentPrefix}/<id>.`,
		input: {
			query: "Ключевые слова или, при regex=true, регулярное выражение.",
			fragment:
				"Вместо query: адрес фрагмента (href его блока). Найдёт статьи всех каталогов, где он стоит; hits — только адреса статей, без matches. Передаётся только с maxHits.",
			catalogName:
				"Ограничить одним каталогом из list_catalogs. Без параметра — поиск по всем каталогам. При regex=true и при itemPath параметр обязателен.",
			itemPath: `Необязательно: искать только в одном узле каталога. ${parameterDescriptions.itemPath} Раздел без recursive — только его собственный текст.`,
			recursive:
				"Необязательно, имеет смысл только с itemPath раздела: true — искать и во всех вложенных статьях и разделах. По умолчанию false.",
			regex: parameterDescriptions.regexQuery,
			maxHits: parameterDescriptions.maxHits,
			maxMatches: `Необязательно, по умолчанию ${agentConfig.searchCatalogsMaxMatchesPerHit}, не больше ${agentConfig.searchCatalogsMaxMatchesLimit}: сколько совпадений возвращать внутри одного документа. Задавай только вместе с itemPath, когда перед заменой нужно увидеть все вхождения в конкретной статье или разделе; в обычном поиске не трогай.`,
		},
	},
	getNavigation: {
		description:
			'Структура каталога: какие в нём разделы и статьи. Открытый каталог до второго уровня уже есть в системном промпте — вызывай, чтобы раскрыть раздел глубже или посмотреть другой каталог; искать конкретную статью — через search_catalogs, а не обходом дерева. Ответ: catalog, root и navigationTree — текстовое дерево, по строке на узел в формате статья "Заголовок" или раздел "Заголовок" [itemPath/], вложенность передана отступом в два пробела. itemPath в скобках есть только у узлов с дочерними — по нему можно раскрыть узел повторным вызовом. Строка, оканчивающаяся на … (+N), имеет N скрытых дочерних: повтори вызов с этим itemPath. itemPath статьи бери из search_catalogs по её заголовку. Без itemPath — дерево от корня.',
		itemKinds: {
			article: "статья",
			category: "раздел",
		},
		input: {
			catalogName: parameterDescriptions.catalogName,
			itemPath: `Необязательно. ${parameterDescriptions.itemPath}`,
			depth: `Необязательно, по умолчанию ${agentConfig.navigationDepthDefault} — не передавай, этого хватает почти всегда. Корень показан всегда и в depth не считается: depth=1 — его дети, depth=2 — дети и внуки. От корня каталога глубже ${agentConfig.navigationDepthDefault} не запрашивай. Скрытое под … (+N) раскрывай отдельным вызовом от этого узла. depth=3 — исключение: только с itemPath небольшого раздела, когда нужно увидеть его целиком.`,
		},
	},
	catalogProperties: {
		title: "Свойства каталога",
		noBody: `${agentConfig.propertiesItemPath} has no body: write only the frontmatter`,
	},
	deleteCatalogItem: {
		description:
			"Удалить статью или категорию (необратимо). Категория удаляется иерархически: вместе с вложенными подкатегориями и статьями. Если нужно удалить всё содержимое раздела, удаляй сам раздел одним вызовом. Успех: JSON с itemPath; у фрагмента ещё usage — в скольких статьях (articles) и каталогах (catalogs) он стоял: там теперь ошибка «фрагмент не найден».",
		input: {
			catalogName: parameterDescriptions.catalogName,
			itemPath: parameterDescriptions.itemPath,
		},
	},
	moveCatalogItem: {
		description:
			"Перенести статью или категорию в пределах каталога. Для категории — рекурсивно со всем содержимым. Передавай конечный toItemPath целиком. Если занят — ошибка, без переноса. Статья→раздел: toItemPath со слэшем; обратное не поддерживается. Родитель в toItemPath обязан быть разделом: если это статья, сначала преобразуй её этим же инструментом (fromItemPath и toItemPath — её путь, второй со слэшем), затем повтори перенос для будущих дочерних элементов.",
		input: {
			catalogName: parameterDescriptions.catalogName,
			fromItemPath: parameterDescriptions.itemPath,
			toItemPath: parameterDescriptions.itemPath,
		},
	},
	createCatalogItem: {
		description:
			"Создать пустую статью или подкатегорию. Тип — из itemPath (слэш = раздел). Последний сегмент itemPath — имя файла; title — заголовок узла. Новый узел встаёт последним среди соседей, order задавать не нужно. Успех: type, itemPath, content — content уже содержит frontmatter, дополни документ через write_catalog_item.",
		input: {
			catalogName: parameterDescriptions.catalogName,
			itemPath: parameterDescriptions.itemPath,
			title: "Заголовок нового узла.",
		},
	},
	writeCatalogItem: {
		description: `Записать текст в существующую статью или раздел. С headingId переписывает главу вместе с подзаголовками, без headingId — документ целиком. ${CHANGED_FRAGMENTS} В content можно смешивать новый текст и блоки из источников. ${COPY_LINKS} ${FILES_IN_TEXT}`,
		input: {
			catalogName: parameterDescriptions.catalogName,
			itemPath: parameterDescriptions.itemPath,
			content:
				"Новый markdown. С headingId — только текст главы, как в read_catalog_item с тем же headingId: строка заголовка главы и её содержимое до следующего заголовка того же или более высокого уровня. Без headingId — полный документ с frontmatter.",
			headingId: "Необязательно: id заголовка из get_catalog_item_headings для замены одной главы.",
		},
	},
	replaceCatalogItem: {
		description: `Точечная текстовая замена oldContent -> newContent в одном документе или по всему каталогу. Используй для небольших правок по точному совпадению (строка, фрагмент). Для переписывания целой главы — write_catalog_item с headingId; для всего документа — write_catalog_item без headingId. Обязательный флаг replaceAll: false — ровно одна замена (если найдено больше 1 вхождения, инструмент вернет ошибку), true — массовая замена всех вхождений. Перед replaceAll=true сначала посмотри все вхождения: search_catalogs с тем же catalogName и тем же itemPath без recursive, с maxMatches, достаточным, чтобы увидеть каждое; при пустом itemPath — без itemPath и без maxMatches, а документы с moreMatches прочитай через read_catalog_item. Замена проще поиска: она меняет только буквальные вхождения oldContent, а поиск находит шире — словоформы, опечатки, части слов; такие находки замена не тронет. Поиск считает строки, замена — вхождения: несколько вхождений в одной строке поиск покажет одним совпадением, а replacedCount посчитает каждое. Убедись по сниппетам, что заменить нужно каждое буквальное вхождение; если нет — удлини oldContent контекстом или меняй по одному с replaceAll=false. При ошибке парсинга текст не обновляется. Успех: JSON { replaceAll, replacedCount, items: [{ catalogName, itemPath, title, replacedCount }] }. Текст фрагмента повторяется в каждой статье, где он стоит: чтобы поправить фрагмент, указывай itemPath одной статьи с ним или самого фрагмента, а не весь каталог. ${CHANGED_FRAGMENTS} ${FILES_IN_TEXT}`,
		input: {
			catalogName: parameterDescriptions.catalogName,
			itemPath: `Необязательно. ${parameterDescriptions.itemPath} Пустая строка — все документы каталога. Непустой путь не захватывает дочерние статьи раздела.`,
			oldContent: `Точный текст для поиска и замены, не может быть пустым. Копируй текст из результата read_catalog_item буквально, символ в символ. НИКОГДА не применяй HTML-экранирование (&lt;, &gt;, &amp;) к <, >, & внутри oldContent и newContent.`,
			newContent: `Текст замены. ${COPY_LINKS}`,
			replaceAll:
				"true — заменить все вхождения, false — заменить только одно. При false и количестве вхождений > 1 инструмент вернет ошибку.",
		},
	},
	saveChatAttachment: {
		markdown:
			"Markdown-вложение нельзя положить файлом рядом со статьёй: в Gramax любой .md — это статья. Прочитай его через read_document и перенеси текст через create_catalog_item и write_catalog_item.",
		description:
			"Скопировать вложение чата рядом со статьёй/разделом, не вставляя ссылку в текст. Чтобы вставить вложение в текст, достаточно указать @attachments/a<n> в write_catalog_item или replace_catalog_item. Успех: href и markdown.",
		input: {
			attachmentItemPath: "Источник: @attachments/a<n> — itemPath из блока прикрепленных файлов.",
			catalogName: parameterDescriptions.catalogName,
			targetItemPath:
				"Куда положить файл: статья — guides/setup, раздел — guides/, корень каталога — пустая строка.",
		},
	},
	getFilesNavigation: {
		description:
			"Содержимое одной директории репозитория каталога — только непосредственные файлы и папки, без рекурсии; чтобы спуститься глубже, вызови снова с dirPath вложенной папки. Ответ: root и tree.children — у каждого узла type и path относительно корня каталога (для read_file и dirPath); у файла статьи ещё itemPath (@resources/r<n>) и originalFilename — по itemPath на него ссылаются и его читают через read_document.",
		input: {
			catalogName: parameterDescriptions.catalogName,
			dirPath:
				"Необязательная стартовая директория: путь относительно корня каталога. Если не указан — список строится от корня каталога.",
		},
	},
	searchFiles: {
		description: `Поиск по текстовым файлам репозитория каталога, включая служебные файлы и исходники статей в формате хранения. Бинарные файлы, изображения, pdf, docx и таблицы Excel (xlsx, xlsm, xltx, xltm, xls, xlsb) не просматриваются. Файлы идут в порядке обхода директорий, без ранжирования. Для поиска по статьям и разделам используй search_catalogs. Ответ: hits (catalogName, filePath, matches) и hasMore — поле есть только когда выдано не всё — либо найдено больше maxHits, либо обход прерван по времени: повтори с большим maxHits или сузь запрос. Строки исходников статей показаны как есть, со ссылками на файлы по именам; чтобы сослаться на такой файл, бери его itemPath (@resources/r<n>) из files у хита. Если найден сам файл статьи, у хита есть itemPath и originalFilename. matches — список совпадений вида { line, text }: line — номер строки, который можно передать в read_file как fromLine, text — сама строка. При regex=false совпадение буквальное и без учёта регистра: без морфологии и без разбиения на слова, несколько слов ищутся как одна фраза подряд; словоформы покрывай основой слова («настро» найдёт «настройка» и «настроить»).`,
		input: {
			query: "Искомая подстрока — ищется буквально, без учёта регистра — или, при regex=true, регулярное выражение.",
			catalogName: parameterDescriptions.catalogName,
			maxMatches:
				"Необязательно: сколько совпадений возвращать внутри одного файла, от 1 до 3. Если не передан — 1. Проси больше одного только когда нужен контекст нескольких вхождений в одном файле.",
			regex: parameterDescriptions.regexQuery,
			maxHits: parameterDescriptions.maxHits,
		},
	},
	readFile: {
		description: `Прочитать служебный файл или исходник статьи из репозитория каталога. Файлы статей (картинки, документы, схемы) читай через read_document по @resources/r<n>. Без headingId и без диапазона — полный текст; с headingId из data.headings — чанк. ${parameterDescriptions.readRange} Статьи и разделы читай через read_catalog_item: read_file отдаёт сырой файл хранения, где ссылки, комментарии и диаграммы записаны в другом формате, и такой текст не подходит для oldContent и write_catalog_item.`,
		tooLarge: "Файл слишком большой. Возьми data.headings из этого ответа и повтори с более узким headingId.",
		rangeTooLarge:
			"Фрагмент слишком большой. Повтори с более узким диапазоном fromLine/toLine — длина файла в data.totalLines.",
		resource: "Это файл статьи, read_file его не читает. Прочитай через read_document по адресу",
		input: {
			catalogName: parameterDescriptions.catalogName,
			filePath: "Путь к файлу относительно корня каталога.",
			headingId:
				"Необязательно: id чанка из data.headings — они приходят вместо content, если файл слишком большой.",
			fromLine: parameterDescriptions.fromLine,
			toLine: parameterDescriptions.toLine,
		},
	},
	gitInspect: {
		description:
			"Просмотр git без изменений репозитория. status — текущие изменения; log — история коммитов; diff — сравнение версий или дифф файла. Сначала status/log, затем diff с oid из log.",
		input: {
			catalogName: "Имя каталога.",
			action: "status | log | diff.",
			filePath:
				"Необязательно: путь файла. Для log — история файла; для diff — hunks этого файла (без filePath — список файлов).",
			limit: "Необязательно для log: сколько коммитов вернуть (по умолчанию 20).",
			from: "Необязательно для diff: oid коммита из git_inspect log. Без from и to — workdir vs HEAD.",
			to: "Необязательно для diff: oid из log или workdir. По умолчанию workdir. Если to — oid, from обязателен.",
		},
	},
	gitDiscard: {
		description:
			"Откатить изменения (и staged, и unstaged): если передан filePaths — откатить только эти файлы, если filePaths не передан — откатить все изменения каталога. Неопубликованная работа пропадёт без возможности вернуть — вызывай только по явной просьбе пользователя откатить или стереть изменения.",
		input: {
			catalogName: "Имя каталога, где нужно откатить изменения.",
			filePaths:
				"Необязательно: список путей файлов. Если не передан — действие применяется ко всем staged+unstaged изменениям в каталоге.",
		},
	},
	gitBranch: {
		description:
			"Ветки git. branches — список (name, oid, remote, current); checkout — переключить: стирает неопубликованную работу, только по явной просьбе пользователя. Сначала branches; oid из ответа — для git_inspect/git_restore.",
		input: {
			catalogName: "Имя каталога.",
			action: "branches | checkout.",
			branch: "Для checkout: имя ветки из branches.",
		},
	},
	gitRestore: {
		description:
			"Записать в workdir файлы из коммита from (oid из log/branches; HEAD не двигается). С filePaths — частично, без — все отличающиеся. Destructive. Незакоммиченное к HEAD — git_discard.",
		input: {
			catalogName: "Имя каталога.",
			from: "Oid коммита из git_inspect log или git_branch branches.",
			filePaths: "Необязательно: пути файлов. Без поля — полный откат к from.",
		},
	},
	httpRequest: {
		description:
			// biome-ignore lint/suspicious/noTemplateCurlyInString: secret placeholder syntax ${NAME.field}
			"HTTP-запрос к внешнему API (аналог curl) от имени пользователя. POST, PUT, PATCH и DELETE меняют данные во внешней системе — если пользователь явно не просил изменения, сначала уточни. Плейсхолдеры секретов ${ИМЯ.поле} подставляются в url, headers, body и auth в момент вызова; в ответе значения снова заменяются плейсхолдерами. Ссылки [title](catalogName/itemPath) в body превращаются во внешние URL Gramax. Текстовый ответ: status, statusText, ok, body. Бинарный ответ сохраняется как вложение сессии: status, ok, attachmentItemPath (@attachments/a<n>), mime, size. Если пользователь отклонил исключение для сертификата, не повторяй действие. Сообщи причину отказа или ошибки и исходную ссылку.",
		input: {
			url: "Полный URL, начинается с http:// или https://.",
			method: "Необязательно: метод запроса, по умолчанию GET.",
			headers: 'Необязательно: объект HTTP-заголовков, например {"Authorization": "Bearer token"}.',
			body: "Необязательно: тело запроса строкой.",
			auth: "Необязательно: HTTP Basic, как curl -u. Объект { username, password }; заголовок Authorization кодируется сам. Для Bearer используй headers.",
		},
		browserBlocked:
			"Скорее всего, запрос заблокировал браузер: в веб-версии Gramax запросы отправляет браузер, а он блокирует сайты без CORS-заголовков и http:// запросы со страницы по https. Такую блокировку браузер сообщает так же, как сетевой сбой, поэтому отсюда их не различить. Не пытайся диагностировать это новыми запросами; ни пользователь, ни администратор не могут снять блокировку в настройках. Скажи пользователю, что такие запросы работают в десктопном приложении Gramax, и продолжай без этих данных.",
	},
	mailRequest: {
		description:
			// biome-ignore lint/suspicious/noTemplateCurlyInString: secret placeholder syntax ${NAME.field}
			"Запрос к IMAP/SMTP (аналог curl --url imaps:// / smtps://). Отправка письма (smtps) и команды STORE, EXPUNGE и MOVE необратимо меняют почтовый ящик — выполняй их только по явной просьбе пользователя. Плейсхолдеры секретов ${ИМЯ.поле} подставляются в url, body и auth. Схема url задаёт протокол. Ответ: status, statusText, ok, body — сырой текст сервера, truncated.",
		input: {
			url: "Полный URL: imaps://host[:port]/mailbox или smtps://host[:port]. Порт можно опустить.",
			command: "Необязательно. IMAP-команда без тега, например UID SEARCH UNSEEN. Для SMTP не передавай.",
			body: "Необязательно. SMTP: RFC822-письмо.",
			auth: "Необязательно: { username, password }. LOGIN/AUTH кодируется сам. Для секретов — плейсхолдеры.",
			attachment:
				"Скачивает одну MIME-часть письма по UID и номеру части в папке из IMAPS URL. Возьми имя файла, MIME-тип и Content-Transfer-Encoding из BODYSTRUCTURE или заголовков части. Передавай без command и body. Возвращает attachmentItemPath, filename, mime и size.",
		},
	},
	searchWeb: {
		description:
			"Поиск в интернете через внешний search API. Используй вместо сырого http_request, когда нужно найти веб-страницы по запросу. Ответ: query, results[{title, url}].",
		input: {
			query: "Поисковый запрос в свободной форме.",
			limit: "Необязательно: количество результатов. Если не передан, используется лимит по умолчанию.",
		},
	},
	compactContext: {
		description:
			"Сжать контекст диалога: история заменяется кратким summary плюс последние сообщения пользователя. Вызывай, когда пользователь явно просит суммаризировать/сжать/компактировать контекст или историю диалога. Сжатие произойдёт перед следующим шагом модели.",
		input: {},
	},
} as const;
