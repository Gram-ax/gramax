// Every board flowchart of stage 1 (no subgraphs, no colours) as of 16.10.2026: the corpus the routing is checked on.
const BOARD_CHARTS: Record<string, string> = {
	"board/epic/copy-attachments/_index.md":
		'flowchart LR\n    C["Копировать или вырезать: в буфер -- текст и ссылки на файлы"] --> V["Вставить"]\n    V --> Q{"Файл удален после копирования?"}\n    Q -->|да| T["Взять из корзины"]\n    Q -->|нет| P{"Файл на месте?"}\n    P -->|да| F["Взять с диска"]\n    P -->|нет| H{"В каталоге есть файл с тем же содержимым?"}\n    H -->|да| M["Взять его"]\n    H -->|нет| X["Элемент не вставлен -- окно со списком файлов"]\n    T --> N["Новый файл рядом со статьей"]\n    F --> N\n    M --> N\n',
	"board/epic/copy-attachments/us/_index.md":
		'flowchart LR\n    E1["1. Корзина"] --> E2["2. Вставка через сервер"]\n    E2 --> E3["3. Вложения"]\n    E2 --> E7["7. Видео"]\n    V["эпик video-attachments"] --> E7\n    E1 --> E4["4. Удаление не трогает чужое"]\n    E4 --> E5["5. Удаление статьи"]\n    E6["6. Внешние приложения"]\n    E3 --> E8["8. Документация"]\n    E5 --> E8\n    E6 --> E8\n    E7 --> E8\n    E2 --> E10["10. Окно вместо плашки"]\n    E2 --> E11["11. Переезды по содержимому"]\n    E1 --> E12["12. Откат в публикации"]\n    E6 --> E13["13. Одиночная картинка"]\n',
	"board/epic/done/article-diff/_index.md":
		'flowchart LR\n    G["публикация · ревизия · merge request"] -->|две версии| C["ядро: два дерева → список изменений"]\n    P["плейграунд: пара из fixtures"] -->|две версии| C\n    C --> M["набор изменений с общими идентификаторами"]\n    M --> B["полосы на полях"]\n    M --> K["маркеры удаления и перемещения, шов"]\n    M --> N["панель: счетчик, переходы, только изменения"]\n',
	"board/epic/done/custom-list-start-number/_index.md":
		'flowchart LR\n    MD["markdown: 7."] -->|разбор: order = 7| S["схема статьи"]\n    S -->|JSON с order| E["редактор tiptap: знает только start"]\n    E -->|сохранение: order нет → 1.| MD\n    S -->|дерево показа: order есть, компонент не читает| R["чтение: ol без start"]\n    R --> CSS["счетчик стиля с нуля"]\n    R --> P["печать: на разрыве счет с 1"]\n    MD -->|Markdoc: только ordered| M["md-блоки и термины: ol без start"]\n    S --> PDF["PDF: ol без start, все уровни цифрами"]\n    S --> DOCX["DOCX: нумерация всегда с 1"]\n',
	"board/epic/done/workspace-tools/_index.md":
		'flowchart LR\n    ENV["GES: env / Cloud: создает сам<br/>путь к репозиторию инструментов"] --> CFG["Конфиг пространства<br/>EnterpriseWorkspaceConfig"]\n    CFG --> WT["core/extensions/workspaceTools<br/>фича, изолирована"]\n    WT -->|"нет каталога -- клон"| R["Каталог .workspace/tools<br/>обычный, скрыт везде"]\n    R -->|"refs/remotes/origin/master"| F["Фрагменты и шаблоны<br/>во всех каталогах"]\n    R -->|"файлы из status"| F\n    WT -.->|"точки стыка"| CORE["Ядро: вложенные каталоги,<br/>поиск в области, UI-слоты"]\n    CFG --> DP["DocPortal: та же фича на сервере,<br/>автопулл и вебхуки"]\n',
	"board/epic/gantt/_index.md":
		'flowchart LR\n    T["Код gantt в статье"] --> P["Разбор кода -- парсер Mermaid"]\n    P --> G["Гант Gramax"]\n    G -- "этап 2: перетащили полоску" --> T\n    A["Свойства статей: начало и окончание"] -- "этап 3" --> G\n',
	"board/epic/gantt/_index.md#2":
		'flowchart LR\n    Q["Очередь mermaid: один вызов за раз"] --> D\n    D["DiagramData, превью кода, полный экран"] -->|"Mermaid, первая строка gantt"| P["mermaid.parse + getDiagramFromText → снимок db"]\n    P --> M["Модель Ганта"]\n    M --> R["Компонент Ганта, SVG"]\n    D -->|"остальные схемы"| S["mermaid.render → SVG, как сейчас"]\n    R --> W["Word: SVG → PNG"]\n    R -. "этап 2" .-> Z["Сериализатор строки задачи"]\n    Z -.-> C["Код диаграммы: файл или блок статьи"]\n',
	"board/epic/gantt/us/_index.md":
		'flowchart LR\n    A["1. Гант вместо картинки Mermaid"] --> B["2. Перетаскивание в Ганте Mermaid"]\n    B --> C["3. Вид «Гант» в представлениях"]\n',
	"board/epic/ges-gitlab-outage/us/config-snapshot.md":
		'flowchart TD\n  start(["check()"]) --> l{"снимок загружен?"}\n  l -- нет --> nl["UNHEALTHY<br/>ENTERPRISE_CONFIG_NOT_LOADED"]\n  l -- да --> r{"обязательные файлы<br/>есть в снимке?"}\n  r -- нет --> dis["UNHEALTHY<br/>ENTERPRISE_CONFIG_DISABLED"]\n  r -- да --> a{"GitLab доступен?"}\n  a -- нет --> deg["DEGRADED<br/>ENTERPRISE_CONFIG_STORAGE_UNAVAILABLE<br/>data.unavailableSince"]\n  a -- да --> ok["HEALTHY"]\n',
	"board/epic/ges-multi-replica/_index.md":
		"flowchart LR\n    C[Клиенты и порталы] --> B[Балансировщик без привязки к реплике]\n    B --> R1[GES, реплика 1]\n    B --> R2[GES, реплика 2]\n    R1 <-->|состояние входа, события| PG[(PostgresPro)]\n    R2 <-->|состояние входа, события| PG\n    R1 -->|конфигурация| GL[GitLab]\n    R2 -->|конфигурация| GL\n",
	"board/epic/home-widgets/_index.md":
		'flowchart LR\n    A["Главная Gramax"] --> B["Ссылка"]\n    A --> C["Группа ссылок"]\n    A --> D["Текст"]\n    A --> E["Встраивание"]\n    B --> F["Новая вкладка или окно внутри Gramax"]\n    E --> G["Живая страница прямо на главной"]\n',
	"board/epic/lab/_index.md":
		"flowchart LR\n    L[Лаборатория] --> D[Демо<br/>этап 1]\n    L --> S[Ситуации<br/>этап 2]\n    L --> F[Флаги<br/>этап 3, сначала исследование]\n    L --> P[Профиль<br/>этап 4]\n    L -.-> T[Тема<br/>отдельный эпик]\n",
	"board/epic/local-semantic-search/us/_index.md":
		'flowchart LR\n    S1["1. Спайк и замер"] --> S2["2. Движок в сборке"] --> S3["3. Доставка модели"] --> S4["4. Векторы"] --> S5["5. Индексация"] --> S6["6. Выдача и интерфейс"] --> S7["7. Браузер"]\n',
	"board/epic/plugin-api/_index.md":
		'flowchart TB\n    D["gx.data — уровень 1<br/>каталоги, статьи, свойства, текст, ссылки, поиск, история<br/>чтение и изменения через план"]\n    P["Плагинное API — уровень 2<br/>contributions, хуки, события, UI, редактор"]\n    D --> A["Скрипт агента"]\n    D --> B["Блок на странице"]\n    D --> P\n    P --> S["Плагины и скрипты каталога"]\n',
	"board/epic/portal-management/_index.md":
		"flowchart LR\n    A[Владелец пространства] -->|меняет состав| G[GES: состав портала]\n    D[Разработчик] -->|push через GES| G\n    G -->|сигнал: состав или содержимое изменились| B[Адрес портала]\n    B --> P1[Экземпляр 1, свой диск]\n    B --> P2[Экземпляр 2, свой диск]\n    P1 <-->|передает сигнал| P2\n    P1 -->|забирает состав, сообщает состояние| G\n    P2 -->|забирает состав, сообщает состояние| G\n",
	"board/epic/prezentacii-i-skhemy.md": "    graph LR\n      A --> B\n    ",
	"board/epic/salt-mockups/us/_index.md":
		'flowchart LR\n    A["1. Рендер Salt"] --> B["2. Макет в статье"] --> C["3. Портал, печать и экспорт"] --> P["4. Salt в блоке PlantUML"] --> D["5. Документация"]\n',
	"board/epic/surveys/_index.md":
		'flowchart LR\n    R["Читатель заполняет опрос"] --> V["Видны только поля, чьи условия выполнены"]\n    V --> S["Отправить"]\n    S --> G["GES: отбросить скрытые поля, проверить обязательные, сохранить"]\n    G --> M["Письмо получателям: кто заполнил + ссылка на отчет"]\n    G --> A["Отчет в админке GES"]\n',
	"board/epic/surveys/us/_index.md":
		'flowchart LR\n    E1["1. Список, дата, сотрудник"] --> E2["2. Условия показа"]\n    E1 --> E3["3. Режим опроса, рассылка, баллы"]\n    E2 -. "скрытые поля не в письме" .-> E3\n    E2 --> E4["4. Новые типы вопросов"]\n',
	"board/epic/undo-history/us/_index.md":
		'flowchart LR\n    S1["1. История статьи"] --> S2["2. Картинки"]\n    CA["copy-attachments: корзина"] --> S2\n    S3["3. Журнал файлов"] --> S4["4. Ctrl+Z в дереве"]\n    S4 --> S5["5. Удаление и создание"]\n    S2 --> S6["6. Документация"]\n    S5 --> S6\n    S1 --> S7["7. Режим markdown"]\n    S7 --> S6\n',
	"board/epic/video-attachments/_index.md":
		"flowchart LR\n    M[модуль стриминга: билеты, LFS batch, Range с окном, кэш]\n    M --> GP[git-proxy GES]\n    M --> CP[облачный git-proxy]\n    M --> DP[портал]\n    M --> APP[десктоп: JS приложения]\n    V[video в десктопе] -->|gx-media://| BR[протокол Tauri — мост, Rust]\n    BR -->|IPC| APP\n    GP --> L[(LFS)]\n    CP --> L\n    DP --> L\n    APP --> L\n",
	"board/raw/shortcuts-registry.md":
		'flowchart LR\n    H["run(ctx, args)"] --> C\n    K1["Mod-alt-m · weight=element"] --> C\n    K2["из настроек · weight=user"] --> C\n    W["when: дескриптор + флаги среды"] --> C\n    B["кнопка"] --> C\n    P["пункт меню"] --> C\n    C["comment.create"] --> R["resolve: раскладка со слоями"]\n    R --> KM["editorProps.handleKeyDown"]\n    R --> DOM["слушатель окна · вне редактора"]\n    R --> UI["lookupKeybinding"]\n',
	"board/standards/markdown/sample-flow.mermaid":
		"flowchart LR\n    A[Markdown source] --> B[Parser]\n    B --> C[Editor AST]\n    C --> D[Formatter]\n    D --> E[Stable Markdown]\n",
	"board/uncategorized/task-loop.md":
		"flowchart LR\n  A[Задача на доске] --> B[Правка] --> C[Локально зелёное] --> D[MR в Draft]\n  D --> E{Видно в вебе?}\n  E -->|да| F[Стенд + демо]\n  E -->|нет| G\n  F --> G[«Назначай»]\n  G --> H[Стас — assignee, Draft остаётся, задача → devrev] --> I[Стас снимает Draft и мержит]\n",
	"board/uncategorized/theme-tokens.md":
		'flowchart LR\n    A["Переменные — 18<br/>15 старых имен<br/>+ --gx-brand, --gx-font, --gx-radius"]\n    H["Классы gx-*<br/>реестр гарантированных имен"]\n    B["core/ui-kit/index.css<br/>палитра + токены кита<br/>:root и .dark"]\n    C["core/styles/*.css<br/>переменные Gramax"]\n    D["Компоненты<br/>core/ + ics-ui-kit"]\n\n    A --> B --> D\n    A --> C --> D\n    H --> D\n',
	"board/epic/playgrounds/scenarios.md":
		'flowchart LR\n    S["scenarios/&lt;id&gt;/<br/>content + steps"] --> V[vite<br/>__SCENARIOS__]\n    V --> B[bundle apps/web]\n    B --> CI[deploy-web-stand-mr]\n    CI --> ST[mr-&lt;IID&gt;-app.gram.ax]\n    ST -->|"?scenario=&amp;step="| H[человек: панель шагов]\n    ST -->|"?scenario=&amp;step="| E[e2e: fill → click → check]\n    S -->|print-links| MR["## Как проверить в MR"]\n',
	"board/epic/plugin-api/_index.md#2":
		'flowchart LR\n    P["Плагин"]\n    P -->|"добавляет"| C["Contributions<br/>menu.add, commands.register"]\n    P -->|"меняет"| H["Хуки<br/>вход в изменение или null"]\n    P -->|"наблюдает"| E["События<br/>article:opened"]\n    C --> A["Публичная поверхность<br/>core/plugins/api + @gramax/sdk"]\n    H --> A\n    E --> A\n    A --> I["Внутренние шины продукта<br/>FSEvents, ItemEvents, ParserEvents"]\n',
};

export default BOARD_CHARTS;
