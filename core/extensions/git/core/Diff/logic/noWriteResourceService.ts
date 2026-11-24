import type { ResourceServiceType } from "@core-ui/ContextServices/ResourceService/ResourceService";

/**
 * Сервис ресурсов, который читает, но не пишет.
 *
 * Через него идут почти все обращения редактора к каталогу: `resourcePaste` на
 * транзакциях `CopyArticles`, загрузка файла при вставке и все удаления ресурсных
 * узлов. Поэтому подмена одного объекта закрывает разом и те каналы, которых никто
 * не перечислил, — а перечень каналов записи уже трижды оказывался неполным.
 *
 * Чтение остается настоящим: картинки открытой статьи должны рисоваться.
 */
const noWriteResourceService = (service: ResourceServiceType): ResourceServiceType => ({
	...service,
	setResource: () => Promise.resolve(""),
	deleteResource: () => Promise.resolve(),
	restoreResource: () => Promise.resolve(false),
});

export default noWriteResourceService;
