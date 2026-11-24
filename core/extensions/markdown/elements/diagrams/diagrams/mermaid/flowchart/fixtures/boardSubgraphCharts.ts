// Every board flowchart with subgraphs and no colours of its author as of 16.10.2026: the corpus of stage 2.
const BOARD_SUBGRAPH_CHARTS: Record<string, string> = {
	"board/epic/ges-gitlab-outage/_index.md#1":
		'flowchart LR\n  users["Пользователи"] --> read\n  admin["Админка"] --> read\n  admin -- "сохранить" --> write\n  hc["/health"] --> state\n\n  subgraph ges["GES"]\n    read["Чтение настроек"] --> snap[["ConfigSnapshot<br/>sha + все файлы"]]\n    write["Запись настроек"]\n    state["Состояние хранилища"]\n    probe["Проверка раз в 30 с"]\n  end\n\n  write -- "один коммит" --> gl[("GitLab")]\n  write -- "успех: обновить снимок" --> snap\n  probe --> gl\n  probe -- "sha изменился: пересобрать" --> snap\n  probe --> state\n  write -- "ошибка" --> state\n',
	"board/epic/local-semantic-search/_index.md#2":
		'flowchart LR\n    subgraph W["Вебвью, TypeScript — как сейчас"]\n        P["ModulithService: разбор статей"]\n        I["Полнотекстовый index.kv"]\n        M["Слияние выдачи, RRF"]\n    end\n    subgraph R["Новый Rust-плагин plugin-gramax-semantic, десктоп"]\n        E["Модель: llama.cpp + GGUF Q8_0"]\n        S["Хранение: semantic.sqlite"]\n        K["Поиск: фильтр + перебор"]\n    end\n    P -->|"чанки, invoke"| E\n    E --> S\n    S --> K\n    K -->|"top-K"| M\n    I --> M\n',
	"board/epic/undo-history/_index.md#2":
		'flowchart TB\n    subgraph E["История статьи — клиент"]\n        R["Запись: начальный документ + транзакции"] --> S["Хранилище по пространству и пути, LRU"]\n        S --> P["Отдельное состояние: проиграть, сверить, подставить"]\n        V["Хеш тела и заголовок из данных страницы"] --> P\n    end\n    subgraph J["Журнал дерева — приложение"]\n        C["Команда дерева в очереди каталога"] --> W["Обертка FileProvider: файлы до и после"]\n        W --> U["undo / redo: вернуть файлы, перечитать каталог"]\n        G["Публикация, синхронизация, ветка, откат"] -->|очистить| U\n    end\n',
};

export default BOARD_SUBGRAPH_CHARTS;
