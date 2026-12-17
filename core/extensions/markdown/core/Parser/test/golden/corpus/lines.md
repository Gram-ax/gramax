---
title: Blocks inside lines
---

Text before [include:./included/part.md] and after.

Text [video:./diagrams/missing.mp4:Clip] end.

Before {% note type="info" %}inside{% /note %} after

- [include:./included/part.md]
- [include:./included/part.md] tail

| Table |
|---|
| [db-table:Orders:./diagrams/missing.yaml] |

{% #anchor %}

Paragraph {% $product %} with a variable.

{% $product %}
