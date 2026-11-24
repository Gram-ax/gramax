const LAUNCH_PLAN = `gantt
    title Запуск портала документации
    dateFormat YYYY-MM-DD
    axisFormat %d.%m
    excludes weekends

    section Подготовка
    Анализ и ТЗ            :done,      tz,    2026-10-01, 5d
    Настройка инстансов    :done,      inst,  after tz, 3d
    section Контент
    Перенос статей         :active,    move,  after inst, 8d
    Редактура              :           edit,  after move, 5d
    section Запуск
    Обучение авторов       :crit,      learn, 2026-10-19, 4d
    Запуск портала         :milestone, go,    after edit learn, 0d`;

export default LAUNCH_PLAN;
