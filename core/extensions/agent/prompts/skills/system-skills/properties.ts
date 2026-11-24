import { agentConfig } from "../../../core/agentConfig";
import type { AgentSkill } from "../skill";

const PROPERTIES = agentConfig.propertiesItemPath;

export const propertiesSkill: AgentSkill = {
	name: "properties",
	itemPath: `${agentConfig.skillPrefix}/properties`,
	catalogName: agentConfig.systemPrefix,
	description:
		"Правка определений свойств каталога. Use when: добавить, переименовать или удалить свойство, поменять его значения, тип, цвет или основную ось разметки (filterProperty). Do NOT use for проставить или поменять значение свойства у статьи.",
	content: `## Правка свойств каталога

Определения свойств лежат в документе ${PROPERTIES} каталога: read_catalog_item, затем write_catalog_item или replace_catalog_item с itemPath ${PROPERTIES}. Документ — только frontmatter без текста: список properties (id, name, type; values — только у Enum и Many; style, icon, options — как прочитал) и filterProperty.

Статьи ссылаются на свойство по id: меняй name, а не id. Новое свойство пиши без id — его создаст Gramax, как в интерфейсе; чтобы сослаться на новое свойство из статей или filterProperty, перечитай ${PROPERTIES} и возьми id оттуда.

Удаление свойства или значения из ${PROPERTIES} удаляет его и из всех статей, как в интерфейсе Gramax: статья, у которой было удалённое значение, теряет всё свойство, у Many — вместе с остальными значениями. Переименование значения в values — тоже удаление. Из каких статей удалено, придёт в removedFrom: id, values (если удалены значения), itemsTotal и первые статьи. Скажи пользователю, что удалил и из каких статей.

## Значение свойства типа Date

В статье значение Date — одна строка в кавычках: полночь нужного дня в часовом поясе пользователя, переведённая в UTC, в формате ISO, как её пишет редактор. 30 октября 2026 при UTC+03:00:

properties:
  - id: Due
    value:
      - "2026-10-29T21:00:00.000Z"

- Кавычки обязательны: без них YAML читает значение как дату, а не как строку, и Gramax показывает «Invalid Date».
- Часовой пояс бери из строки «Сегодня:» в контексте сообщений пользователя.
`,
};
