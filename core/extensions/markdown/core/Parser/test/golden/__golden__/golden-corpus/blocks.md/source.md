:::note Note with title

Note body with a list:

- one
- two

:::

:::tip

Tip without title

:::

:::danger:true Collapsed danger

Hidden body

:::

:::hotfixes:true Show details

Text under cut with **bold**.

:::

[alert:info:Important]

Alert body.

[/alert]

[tabs]

[tab:First]

First tab body.

[/tab]

[tab:Second]

Second tab body with `code`.

[/tab]

[/tabs]

<scenario display="list">
  <step id="type" title="Card type">
    Ask which card it is.

    <choice to="reason" text="Debit" />
  </step>
  <step id="reason" title="Reason">
    Ask what happened.

    - Lost
    - Stolen
  </step>
</scenario>

[include:./included/part.md]

[drawio:./diagrams/export.svg]

[mermaid:./diagrams/export.mermaid]

[plant-uml:./diagrams/export.puml]

[openapi:./diagrams/export.yaml:true]

[db-diagram:./diagrams/missing.yaml]

[db-table:Orders:./diagrams/missing.yaml]

![Picture](./diagrams/export.png "Caption")

[video:https://www.youtube.com/watch?v=UkSiywrWG3A:Caption]

[view:hierarchy=none::::List]

[html]

<div class="custom"><p>Raw <b>HTML</b> block</p></div>

[/html]

Paragraph with inline html tag.