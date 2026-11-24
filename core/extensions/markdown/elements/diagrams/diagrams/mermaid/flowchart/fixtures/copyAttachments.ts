// board/epic/copy-attachments/_index.md: ten nodes, three of them decisions, eleven lines, six labels.
const COPY_ATTACHMENTS = `flowchart LR
    C["Копировать или вырезать: в буфер -- текст и ссылки на файлы"] --> V["Вставить"]
    V --> Q{"Файл удален после копирования?"}
    Q -->|да| T["Взять из корзины"]
    Q -->|нет| P{"Файл на месте?"}
    P -->|да| F["Взять с диска"]
    P -->|нет| H{"В каталоге есть файл с тем же содержимым?"}
    H -->|да| M["Взять его"]
    H -->|нет| X["Элемент не вставлен -- окно со списком файлов"]
    T --> N["Новый файл рядом со статьей"]
    F --> N
    M --> N`;

export default COPY_ATTACHMENTS;
