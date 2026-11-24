export const SKILL_PROMPT_MAP = {
	skillsPreamble:
		"Доступные скиллы: адрес и description — when to use. Читай скилл через read_catalog_item: catalogName и itemPath — из адреса по правилу раздела «Адреса и ссылки».",
	systemSkillsPreamble: "Системные скиллы (read-only).",
	catalogSkillsPreamble: "Скиллы каталога, можно read, create, write, replace, delete.",
	forcedSkillPreamble:
		"Пользователь попросил использовать именно этот скилл. Его полный контент уже дан ниже. Считай этот контент обязательной инструкцией и НЕ вызывай read_catalog_item для этого скилла повторно (вызов возможен только для других скиллов при необходимости).",
} as const;
