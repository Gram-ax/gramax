# Удаление организации в GES Cloud

## 1. Цель

Добавить возможность удаления организации владельцем в GES Cloud без нарушения целостности финансовой истории (платежи, счета, сверки, AI-списания) и с безопасной отложенной очисткой данных и внешних ресурсов.

---

## 2. Продуктовые правила и ограничения

1. **Права доступа:** удалить организацию может только её владелец (`membership_roles.code = 'owner'`).
2. **Последняя организация:** пользователь не может удалить последнюю активную организацию, в которой он является `owner` (ситуация, когда у пользователя нет ни одной организации-владения, не допускается).
3. **Юридическое лицо, платная подписка и незавершённые платежи:**
   * Если организация переведена на юрлицо (`billing_mode = 'legal_entity'`) — самостоятельное удаление блокируется с просьбой связаться с поддержкой (`legal-entity-organization`).
   * Если у организации активная платная подписка (`plan = 'paid'`, `status = 'active'` и `cancel_scheduled_at IS NULL`) — удаление блокируется с просьбой сначала отменить подписку (`active-paid-subscription`).
   * Если по подписке организации есть незавершённые (`pending`) платежи (любого вида, включая пополнение AI-кошелька) — удаление блокируется до завершения платежа (`pending-payment-exists`).
   * Если организация на физлице (`billing_mode = 'individual'`), нет `pending`-платежей, и подписка на тарифе `free`, либо в статусе `past_due` / `suspended`, либо на платном активном тарифе уже оформлена отмена (`cancel_scheduled_at IS NOT NULL`) — удаление разрешено.
4. **Отложенное физическое удаление (grace period):**
   * По умолчанию данные и внешние ресурсы удаляются через **7 дней** после нажатия «Удалить».
   * Срок конфигурируется через env-переменную `ORGANIZATION_PURGE_DELAY_DAYS` (дефолт `7`).
5. **UI/UX:**
   * Кнопка «Удалить организацию» размещается на вкладке настроек «Организация» (`GesCloudOrganizationComponent`) и видна только `owner`.
   * Подтверждение через обычную confirmation-модалку.
   * После успешного удаления на сервере фиксируется событие аналитики `organization_deleted`, организация убирается из стора, и пользователь автоматически переключается на другую доступную организацию.

---

## 3. Высокоуровневая архитектура

### Tombstone на корневой сущности `organizations`
Строка в `organizations` и вся финансовая история (`subscriptions`, `payments`, `yookassa_payments`, `legal_entity_invoices`, `bank_transfer_payments`, `org_balance_ledger`, `ai_usage_charges`, `ai_transcription_charges`, `renewal_attempts`) **не удаляются физически**:
* В `organizations` добавляются поля `deleted_at` (момент мягкого удаления пользователем) и `purged_at` (момент завершения физической очистки данных и внешних ресурсов).
* Старый 5-символьный `organizations.id` остаётся занятым и никогда не переиспользуется.
* Запоздалые вебхуки YooKassa и банковские сверки продолжают отрабатывать без ошибок FK.

### Двухфазное удаление

#### Фаза 1 — Синхронно при нажатии «Удалить» (в одной DB-транзакции)
1. Блокировка строки пользователя (`SELECT ... FROM users ... FOR UPDATE`) и подписки организации (`SELECT ... FROM subscriptions ... FOR UPDATE`) для защиты от гонок.
2. Проверка правил: `owner`, не последняя активная организация-владение, не юрлицо (`billing_mode != 'legal_entity'`), нет активной платной подписки без отмены (`!(plan = 'paid' AND status = 'active' AND cancel_scheduled_at IS NULL)`), нет незавершённых (`pending`) платежей по подписке (включая `ai_wallet_topup`).
3. Проставление `organizations.deleted_at = now()`.
4. Немедленное закрытие внешних точек входа:
   * физическое удаление `access_tokens`;
   * физическое удаление всех `invites` организации;
   * отвязка `payment_methods` и перевод незавершённых `payment_method_bindings` (`status = 'pending'`) в `inactive`;
   * отмена всех незавершённых задач организации в `scheduled_billing_tasks` по `organization_id` (строго до постановки `purge_deleted_organization`);
   * снятие с публикации всех статических сайтов организации (`unpublishOrganizationSites`), включая выставление `cancel_requested_at = now()` для уже бегущих сборок (`status = 'running'`).
   * Связи `users_organizations` сохраняются до Фазы 2 (чтобы в течение grace period организацию можно было восстановить через поддержку без потери ролей и состава).
5. Постановка фоновой задачи `purge_deleted_organization` в `scheduled_billing_tasks` (`BillingWorker`) с `run_at = now() + ORGANIZATION_PURGE_DELAY_DAYS`.
6. После коммита транзакции — инвалидация in-memory кэшей организации (одноподовый деплой):
   * удаление `organizationId` из `ExistingKeysCache` (`CheckOrganizationExistsUseCase`), чтобы поддомен сразу начал возвращать 404;
   * очистка кэшированных per-org зависимостей и сервисов (`organizationSpecificDepsMap` в `GesCloudApplication`, `_cachedServices` в `ServiceProviderByOrganization`).

#### Фаза 2 — Фоновая очистка спустя X дней (`BillingWorker`, идемпотентно)
1. Проверка `deleted_at IS NOT NULL AND purged_at IS NULL` (защита на случай, если организацию восстановили).
2. При `gitMaintenance = true` — перенос запуска через `reschedule(id, runAt)` в `BillingWorker` / `SqlScheduledTaskRepository` (без инкремента `attempts` и без отправки в dead-letter).
3. Идемпотентная очистка внешних ресурсов (любой `404` / `NoSuchKey` считается успехом):
   * `WidgetStorage` (S3/MinIO) — удаление объектов виджетов организации из персональных (`workspace_user_layouts.items`) и глобальных (`workspace_configs.layout`) лэйаутов;
   * GitLab — немедленное удаление группы организации целиком (`DELETE /api/v4/groups/:id`; если в инстансе GitLab включено отложенное удаление `deletion_adjourned_period > 0`, выполнить повторный вызов с `permanently_remove=true&full_path=...`);
   * Vault (`GesCloudVaultSecretsStorage`) — полное удаление секретов и всех их версий в KV v2 через `DELETE /v1/<mount>/metadata/<orgId>` (не soft-delete `/data/...`).
4. Финальная очистка БД в транзакции:
   * повторная проверка `deleted_at IS NOT NULL AND purged_at IS NULL` под блокировкой `SELECT ... FROM organizations WHERE id = $1 FOR UPDATE` (защита от повторного/параллельного запуска при истечении `LOCK_LEASE_MS` и от гонки с восстановлением);
   * вызов `unpublishOrganizationSites` **до** удаления `workspace_configs` (по аналогии с `DeleteRepositoryConfigsUseCase`):
     * уже снятые с публикации/непубликовавшиеся сайты (`branch IS NULL`) удаляются из `static_sites` сразу в этой транзакции;
     * если для какого-то сайта `unpublish` в Фазе 1 не завершился (например, упал), для него ставится/сохраняется задача `kind = 'unpublish'` в `static_site_builds`; далее каскадное удаление `repository_configs` выставляет `static_sites.repository_id = NULL` (`ON DELETE SET NULL`), и когда `StaticBuilderAgent` завершит снятие файлов, `SqlDbStaticSiteRepository._completeJob` увидит `isCatalogDeleted === true` и автоматически удалит оставшуюся строку `static_sites` (вместе со `static_site_builds` и `static_site_events`);
   * физическое удаление `users_organizations`, `workspace_configs` (каскадно удалит `workspace_members`, `workspace_user_layouts`, `repository_configs`, `repository_role_assignments`, `repository_reviewer_branches`), `organization_configs`;
   * проставление `organizations.purged_at = now()`.

### Изоляция удалённых организаций (фильтрация `deleted_at IS NULL`)
Фильтр требуется в репозиториях, при принятии инвайтов и в фоновых биллинговых use-case'ах:
1. `SqlDbOrganizationRepository`: `getOrganizationById`, `updateOrganization`, `checkOrganizationExists` (+ отдельный метод `isOrganizationIdTaken` без фильтра для `CreateOrganizationUseCase`).
2. `SqlUserOrganizationRepository`: 3 кросс-организационных метода по `userMail` (`getOrganizationIdsUserHaveAccessTo`, `getOrganizationBelongsToUser`, `countOrganizationsOwnedByUser`).
3. `AcceptInviteUseCase` / `SqlDbInviteRepository`: проверка `organizations.deleted_at IS NULL` при получении и принятии инвайта (так как `AcceptInviteService` работает на корневом домене в обход `checkOrganizationExistsMiddleware`).
4. Биллинговые use-case'ы (`RenewalChargeUseCase`, `RetryChargeUseCase`, `TransitionToSuspendedUseCase`, `TransitionToFreeUseCase`, `TransitionToPastDueUseCase` — если применим к `individual`): проверка `organizations.deleted_at IS NULL` внутри транзакции под `subscriptions FOR UPDATE` (защита от гонки, если `BillingWorker` успел захватить задачу до коммита Фазы 1; при `deleted_at IS NOT NULL` транзакция откатывается и задача завершается без сайд-эффектов).

Запросы к поддомену удалённой организации (`<org>.gramax.com/*`) отсекаются глобальным `checkOrganizationExistsMiddleware` (с немедленной инвалидацией `ExistingKeysCache` после коммита Фазы 1).

### Заметка на будущее: ручное восстановление через поддержку (обсудить после реализации)
* В течение grace period организацию можно восстановить через БД (`deleted_at = NULL` + отмена задачи `purge_deleted_organization`), сохранив `users_organizations` и репозитории.
* **Ограничения, которые нужно учесть в runbook восстановления:**
  * удалённые `access_tokens`, `invites`, отвязанные `payment_methods` и снятые статические сайты не восстанавливаются автоматически (их нужно пересоздать/переопубликовать);
  * если организация удалялась на тарифе `paid` с оформленной отменой (`cancel_scheduled_at IS NOT NULL`), задача `transition_to_free` была отменена в Фазе 1 — при восстановлении её нужно пересоздать, иначе подписка останется на `paid` бессрочно.

---

## 4. Поэтапный план реализации

### Этап 1. Миграция БД и фильтрация `deleted_at` в репозиториях
- [x] Добавить миграцию:
  - колонки `deleted_at` (`timestamptz`) и `purged_at` (`timestamptz`) в `organizations` + partial-индекс `WHERE deleted_at IS NULL`;
  - тип задачи `purge_deleted_organization` в `scheduled_task_types`.
- [x] Обновить типы БД (`GesCloudDbEntities.ts`).
- [x] Обновить `SqlDbOrganizationRepository` (фильтр `deleted_at IS NULL` + `isOrganizationIdTaken` для `CreateOrganizationUseCase`).
- [x] Обновить `SqlUserOrganizationRepository` (фильтр `o.deleted_at IS NULL` в 3 методах по `userMail`).
- [x] Добавить проверку `organizations.deleted_at IS NULL` в `AcceptInviteUseCase` / `SqlDbInviteRepository` (защита от принятия инвайта в удалённую организацию на корневом домене).
- [x] Добавить проверку `organizations.deleted_at IS NULL` в биллинговых use-case'ах (`RenewalChargeUseCase`, `RetryChargeUseCase`, `TransitionToSuspendedUseCase`, `TransitionToFreeUseCase`, при необходимости `TransitionToPastDueUseCase`) и покрыть `.db.test.ts` тестами.
- [x] Прогнать unit/db-тесты и `biome check`.

### Этап 2. Бэкенд — Фаза 1 (синхронное мягкое удаление и HTTP-эндпоинт)
- [x] Добавить env-переменную `ORGANIZATION_PURGE_DELAY_DAYS` (дефолт `7`).
- [x] Добавить метод инвалидации (`delete`) в `ExistingKeysCache` / `CheckOrganizationExistsUseCase` и очистку per-org кэшей (`organizationSpecificDepsMap` в `GesCloudApplication`, `_cachedServices` в `ServiceProviderByOrganization`).
- [x] Реализовать `DeleteOrganizationUseCase` (проверки с `FOR UPDATE` на `users` и `subscriptions`, запрет для `billing_mode = 'legal_entity'`, активной `paid`-подписки без отмены и при наличии любых `pending`-платежей, `deleted_at = now()`, очистка токенов/инвайтов/карт и перевод pending-`payment_method_bindings` в `inactive`, отмена всех незавершённых задач организации в `scheduled_billing_tasks` по `organization_id`, `unpublishOrganizationSites` с отменой бегущих сборок, постановка задачи `purge_deleted_organization`, инвалидация кэшей после коммита).
- [x] Реализовать `DeleteOrganizationService` (при успехе возвращает `200 OK` с `{ organizationId, redirectUrl }` следующей доступной организации владельца) и зарегистрировать маршрут в `createApiMiddleware.ts` под `CheckOrganizationOwnerUseCase`.
- [x] Добавить логирование `gesCloudOrganizationDeleted` (с регистрацией в `GesCloudLogContext.ts` и `CefLogFormatter.ts`) и серверное событие аналитики `organization_deleted` (`ServerAnalyticsEventName`, запись в `DeleteOrganizationService`).
- [x] Написать unit- и `.db.test.ts` тесты на `DeleteOrganizationUseCase` и `DeleteOrganizationService`, прогнать `biome check`.

### Этап 3. Бэкенд — Фаза 2 (фоновый purge через `BillingWorker`)
- [x] Добавить поддержку `reschedule(id, runAt)` (без инкремента `attempts` и dead-letter) в `SqlScheduledTaskRepository` и `BillingWorker`.
- [x] Добавить идемпотентные методы удаления:
  - немедленное удаление группы организации целиком в GitLab (`DELETE /api/v4/groups/:id`, с учётом `permanently_remove=true&full_path=...` при включённом `deletion_adjourned_period`);
  - удаление метаданных и всех версий секретов организации в `HashicorpVaultClient` / `GesCloudVaultSecretsStorage` (`DELETE /v1/<mount>/metadata/<orgId>`);
  - сбор и удаление ключей виджетов организации из `workspace_user_layouts.items` и `workspace_configs.layout` в `WidgetStorage`.
- [x] Реализовать `PurgeDeletedOrganizationUseCase` и хендлер в `BillingWorker` (идемпотентность, проверка `deleted_at`/`purged_at` в начале и повторно под `organizations ... FOR UPDATE` в финальной транзакции, вызов `unpublishOrganizationSites` до удаления `workspace_configs` по паттерну `DeleteRepositoryConfigsUseCase`, перенос через `reschedule` при `gitMaintenance`, логирование purge-событий в `GesCloudLogContext.ts` и `CefLogFormatter.ts`).
- [x] Подключить хендлер в `GesCloudApplication.ts`.
- [x] Написать unit- и `.db.test.ts` тесты на `PurgeDeletedOrganizationUseCase` и хендлер, прогнать `biome check`.

### Этап 4. Фронтенд (UI, модалка, переключение)
- [x] Добавить коды ошибок `last-owned-organization`, `active-paid-subscription`, `legal-entity-organization` и `pending-payment-exists` в `GesError.ts` (`gesErrorCodeByResponse`).
- [x] Добавить `deleteOrganization()` в `GesCloudApi.ts` (возвращает `{ organizationId, redirectUrl }` следующей организации) и `removeOrganization()` в `GesCloudOrganizationStore.ts`.
- [x] Добавить в `GesCloudOrganizationComponent.tsx` кнопку «Удалить организацию» (только для `owner`) и confirmation-модалку `DeleteOrganizationModal` с обработкой ошибок, блокировкой закрытия при `isLoading` и автоматическим переключением на другую доступную организацию.
- [x] Добавить локализацию (`locale.ru.ts`, `locale.en.ts`).
- [x] Написать unit-тесты на `DeleteOrganizationModal` и `GesError`, прогнать `biome check`.

### Этап 5. E2E-тест и финальная проверка
- [x] Добавить E2E-тест в `e2e-pw/platforms/web/ges-cloud/tests/` (удаление созданной организации, переключение на оставшуюся, отсутствие удалённой организации в списке, запрет удаления последней).
- [x] Прогнать все затронутые unit-тесты и `biome check`.
