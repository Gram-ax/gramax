const SAVE_FLOW = `sequenceDiagram
    autonumber
    actor U as Автор
    participant E as Редактор
    box Сервер Gramax
    participant S as Бэкенд
    participant G as GitLab
    end
    U->>E: Сохранить статью
    activate E
    E->>S: POST /article/save
    activate S
    S->>S: Проверить права
    alt Есть права
        S->>G: git push
        G-->>S: 200 OK
        S-->>E: Сохранено
    else Нет прав
        S-->>E: 403 Нет доступа
    end
    deactivate S
    Note over E,S: При обрыве связи редактор повторяет запрос
    loop Каждые 30 с
        E-)S: Синхронизация
    end
    E-->>U: Готово
    deactivate E`;

export default SAVE_FLOW;
