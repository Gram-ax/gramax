# Причал

Швартовка ведется по команде капитана, **кранцы** вывешивают _заранее_, а `трос` проверяют.

## Порядок

1. Подойти к причалу малым ходом.
2. Подать носовой конец.
   - Проверить кнехт.
   - Выбрать слабину.

- [ ] Отметить время
- [x] Доложить вахтенному

Нажми [kbd:Ctrl+Z], чтобы отменить. Ссылка на [соседний раздел](./other.md) и на [статью без расширения](./berth/mooring). Иконка [icon:anchor] в строке.

| Параметр | Значение |
| --- | --- |
| Скорость | два узла |
| Ветер | до 12 м/с |

[alert:info:Важно]

Текст предупреждения о течении.

[/alert]

:::note Заметка лоцмана

Лоцман поднимается на борт у буя.

:::

```bash
echo "швартовы отданы"
```

[tabs]

[tab:Днем]

Дневные огни.

[/tab]

[tab:Ночью]

Ночные огни.

[/tab]

[/tabs]

[html]

<div class="box">Лоцманская карта</div>

[/html]

[fragment:frag]

Подробнее <fragment-link id="frag">в заметке лоцмана</fragment-link>, бланк — [акт швартовки](./act.pdf).

Статус причала: [inline-property:status]

<scenario display="list">
  <step id="moor" title="Швартовка">
    Подать носовой конец.
  </step>
  <step id="unload" title="Выгрузка">
    Открыть трюм.
  </step>
</scenario>

[db-table:Orders:./tables.yaml]

[db-diagram:./tables.yaml]

[bpmn:./process.bpmn]

[plant-uml:./salt.puml]

[drawio:scheme.svg]

[mermaid:flow.mermaid]

[plant-uml:seq.puml]

![Схема причала](route.png)

---

Последний абзац.
