export const SKILL_PROMPT_MAP = {
	skillsPreamble:
		"Доступные скиллы: адрес и description — when to use. Читай скилл через read_catalog_item: catalogName и itemPath — из адреса по правилу раздела «Адреса и ссылки».",
	systemSkillsPreamble: "Системные скиллы (read-only).",
	workspaceSkillsPreamble:
		'Скиллы пространства (read-only). catalogName: "@workspace". Это второй алиас только для чтения, как "@system": читай эти скиллы через read_catalog_item с catalogName "@workspace"; создавать, менять и удалять их нельзя — их правит пользователь в общих материалах, а новый скилл создавай в каталоге. Ссылку на такой скилл оформляй как [название](@workspace/@skills/<название>).',
	catalogSkillsPreamble: "Скиллы каталога, можно read, create, write, replace, delete.",
	forcedSkillPreamble:
		"Пользователь попросил использовать именно этот скилл. Его полный контент уже дан ниже. Считай этот контент обязательной инструкцией и НЕ вызывай read_catalog_item для этого скилла повторно (вызов возможен только для других скиллов при необходимости).",
} as const;
