import { agentConfig } from "../../../core/agentConfig";
import type { AgentSkill } from "../skill";

export const commentsSkill: AgentSkill = {
	name: "comments",
	itemPath: `${agentConfig.skillPrefix}/comments`,
	catalogName: agentConfig.systemPrefix,
	description: "Создание и редактирование комментариев в статье.",
	content: `## Комментарии в статье

- Комментарии редактируются в тексте статьи через теги \`<comment>\` и \`<message>\`.
- Формат блока:
  <comment id="...">
  <message>Текст комментария</message>
  выделенный фрагмент статьи
  </comment>
- Первый \`<message>\` — основной комментарий, следующие \`<message>\` — ответы.
- Если \`id\` отсутствует, это новый комментарий.
- Для изменения комментария редактируй целиком блок \`<comment>...</comment>\`.
- Если поменять текст статьи, который обёрнут в \`<comment>\`, то это отразится в статье, не только в комментарии.
- Резолв комментария = удаление. Чтобы резолвить, удали весь блок \`<comment>...</comment>\`, ОСТАВИВ выделенный фрагмент статьи.`,
};
