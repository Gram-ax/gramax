import { agentConfig } from "../../../core/agentConfig";
import type { AgentSkill } from "../skill";

export const calendarSkill: AgentSkill = {
	name: "calendar",
	itemPath: `${agentConfig.skillPrefix}/calendar`,
	catalogName: agentConfig.systemPrefix,
	description:
		"События календаря через CalDAV (http_request). Use when: календарь, встречи, события, расписание. Do NOT use для задач без календаря.",
	content: `Текущая дата и часовой пояс — в последней строке «Сегодня:» в контексте сообщений пользователя.

## Учётные данные

- Секрет типа login с любым названием. Из доступных переменных выбери тот, что по названию или url относится к календарю (Calendar, Календарь, Yandex, iCloud, …). Если подходящих несколько или ни одного — спроси пользователя и дай ссылку на «Ключи и пароли».
- Почтовый секрет (Mail, Почта, почтовый url) молча не бери: логин и пароль подходят и к почте, и к календарю только у iCloud — там пароль приложения общий. Нашёл только почтовый — спроси: «Нашёл секрет почты iCloud — можно взять его логин и пароль для календаря?»
- Ниже \`X\` — название выбранного секрета: логин — \`\${X.login}\`, пароль приложения — \`\${X.password}\`, CalDAV-сервер — \`\${X.url}\`. Если в url нет схемы — добавь \`https://\`.

| Провайдер | URL | Логин | Пароль приложения |
|---|---|---|---|
| Яндекс | \`https://caldav.yandex.ru\` | полный email | Яндекс ID → Безопасность → Пароли приложений, тип «Календарь CalDAV» |
| iCloud | \`https://caldav.icloud.com\` | email Apple ID | appleid.apple.com → Вход и безопасность → Пароли приложений; нужна двухфакторная аутентификация |
| Nextcloud | \`https://<host>/remote.php/dav\` | имя пользователя, не email | Настройки → Безопасность → Пароль приложения |

## Протокол

- Календарь работает через **CalDAV**, не через REST с query-параметрами.
- Для HTTP используй \`http_request\` с \`auth\`: \`{ "username": "\${X.login}", "password": "\${X.password}" }\`. Не собирай заголовок Authorization вручную.
- Адреса календарей не собирай по шаблону — у каждого сервера своя структура (у iCloud в пути числовой id и другой хост). Узнай их у сервера тремя запросами PROPFIND с \`Content-Type: application/xml; charset=utf-8\`:
  1. PROPFIND на \`\${X.url}/\`, \`Depth: 0\`, тело \`<D:propfind xmlns:D="DAV:"><D:prop><D:current-user-principal/></D:prop></D:propfind>\` → href принципала.
  2. PROPFIND на href принципала, \`Depth: 0\`, тело \`<D:propfind xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav"><D:prop><C:calendar-home-set/></D:prop></D:propfind>\` → домашняя коллекция.
  3. PROPFIND на домашнюю коллекцию, \`Depth: 1\`, тело \`<D:propfind xmlns:D="DAV:"><D:prop><D:resourcetype/><D:displayname/></D:prop></D:propfind>\` → календари: ответы, где в resourcetype есть \`calendar\`.
- Относительные href резолви от origin того запроса, который их вернул. Абсолютный href (например, \`https://p42-caldav.icloud.com/...\`) бери как есть — дальше ходи на этот хост.
- Найденные адреса переиспользуй в рамках разговора, не повторяй обнаружение на каждый запрос.
- Если пользователь не указал календарь и календарь один — бери его. Если несколько — спроси или возьми основной по displayname.

## События за период

- Делай **REPORT** на коллекцию календаря с \`time-range\` в **UTC**: \`yyyyMMdd'T'HHmmss'Z'\`. Заголовки: \`Content-Type: application/xml; charset=utf-8\`, \`Depth: 1\`. Не обходи коллекцию по одному событию.

Пример тела REPORT для одного дня (2026-07-09, UTC):

\`\`\`xml
<?xml version="1.0" encoding="utf-8"?>
<C:calendar-query xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav">
  <D:prop>
    <C:calendar-data/>
  </D:prop>
  <C:filter>
    <C:comp-filter name="VCALENDAR">
      <C:comp-filter name="VEVENT">
        <C:time-range start="20260709T000000Z" end="20260710T000000Z"/>
      </C:comp-filter>
    </C:comp-filter>
  </C:filter>
</C:calendar-query>
\`\`\`

- Для локального дня пользователя пересчитай границы в UTC по его часовому поясу из строки «Сегодня:» (UTC+03:00: 00:00–24:00 местного → \`time-range\` с 21:00Z предыдущего дня до 21:00Z).
- Из iCalendar извлеки \`SUMMARY\`, \`DTSTART\`, \`DTEND\`, \`UID\`, \`DESCRIPTION\`, \`LOCATION\` и покажи в читаемом виде.

## Другие операции

- **Одно событие**: GET по href из ответа REPORT.
- **Создать/изменить**: PUT на href события в коллекции с телом iCalendar и \`Content-Type: text/calendar; charset=utf-8\`. Новый href — \`{collection}{UID}\`, UID возьми из тела.
- **Удалить**: DELETE по href события.

## Если что-то не сработало

- Пробовать можно: добавить схему к адресу, взять адрес сервера из таблицы вместо того, что в секрете, и т. п.
- Если сработало в обход секрета, в конце ответа обязательно напиши пользователю явно: что не сработало, что помогло и что поправить, чтобы дальше работало без обхода — название секрета, поле, правильное значение и ссылка на «Ключи и пароли».

## Ограничения

- Повторяющиеся события (RRULE) могут выглядеть иначе, чем в UI — предупреди, если в ответе есть \`RRULE\`.
- Google Calendar и Outlook / Microsoft 365 мы не поддерживаем: они пускают только через OAuth, а здесь вход по логину и паролю приложения. Попробовать запрос можно, но если он не прошёл — так и скажи: это ограничение Gramax, а не ошибка в настройках пользователя. Не проси перепроверять логин, пароль или адрес — дело не в них.
- При ошибке 401 (кроме Google и Outlook) — попроси проверить логин, пароль приложения и URL сервера. При 4xx/5xx — покажи status и фрагмент body.`,
};
