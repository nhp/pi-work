# Jira templates and ADF recipe

The templates are binding. Keep headings, order, and wording exactly. Jira wiki markup shown here is the reference structure; the actual issue is created as ADF (see below).

## User Story

```
*Als*
*möchte ich*
*um*

{panel:bgColor=#DEEBFF}
*Ziel / Erwartung / Was ist das Problem*
{panel}
*Problem:*
*Erwartung:*
*Ziel:*
{panel:bgColor=#e3fcef}
*Akzeptanzkriterien*
{panel}
[]
{panel:bgColor=#ffebe6}
*Abgrenzungskriterien*
{panel}
*
{panel:bgColor=#eae6ff}
*Informationen*
{panel}
*
{panel:bgColor=#fffae6}
*Technische Hinweise / Konzeption*
{panel}
*
{panel:bgColor=#fffae6}
*Testhinweise*
{panel}
*
```

## Bug

```
*Was habe ich getan?*

*Was habe ich erwartet?*

*Was ist passiert? / Was habe ich beobachtet?*

{panel:bgColor=#DEEBFF}
*Ziel / Erwartung / Was ist das Problem*
{panel}
```

Continue as in User Story from there on.

## Task and Spike

Like User Story, without the three lines Als / möchte ich / um. The ticket starts with the panel "Ziel / Erwartung / Was ist das Problem".

## Panel mapping

A panel is a coloured heading bar. Its content is only the bold title. The text that belongs to the section follows below the panel, outside it.

| Wiki markup | ADF `panelType` |
|---|---|
| `{panel:bgColor=#DEEBFF}` | `info` |
| `{panel:bgColor=#e3fcef}` | `success` |
| `{panel:bgColor=#ffebe6}` | `error` |
| `{panel:bgColor=#eae6ff}` | `note` |
| `{panel:bgColor=#fffae6}` | `warning` |

## ADF recipe

Pass the description to `jira_createJiraIssue` as a document object with `contentFormat: "adf"`. Node shapes:

- Paragraph with bold lead: `{"type":"paragraph","content":[{"type":"text","text":"Als","marks":[{"type":"strong"}]},{"type":"text","text":" Handwerker"}]}`
- Panel: `{"type":"panel","attrs":{"panelType":"info"},"content":[{"type":"paragraph","content":[{"type":"text","text":"Ziel / Erwartung / Was ist das Problem","marks":[{"type":"strong"}]}]}]}`
- Checkboxes: `{"type":"taskList","attrs":{"localId":"tl-1"},"content":[{"type":"taskItem","attrs":{"localId":"ti-1","state":"TODO"},"content":[{"type":"text","text":"Kriterium"}]}]}`
- Nested checkboxes: put a second `taskList` directly after the parent `taskItem`, inside the same outer `taskList`.
- Bullets: `{"type":"bulletList","content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Punkt"}]}]}]}`
- Empty placeholder: an empty `bulletList` is invalid. For an empty text section use `{"type":"paragraph"}`. For empty acceptance criteria use a `taskList` with one `taskItem` without text.

Every `localId` must be unique within the document. The root is `{"type":"doc","version":1,"content":[ ... ]}`.

Order of root nodes for a User Story: three paragraphs (Als, möchte ich, um), info panel, paragraphs Problem / Erwartung / Ziel, success panel, taskList, error panel, bulletList or paragraph, note panel, bulletList or paragraph, warning panel, content, warning panel, content.

After creating, read the issue back and check that panels and checkboxes arrived. If Jira rejects the ADF, report the error to the user. Do not fall back to markdown silently, since that loses panels and checkboxes. Offer wiki markup in a code block instead.

## Draft in chat

Show a header line with project, type, title, epic proposal, priority proposal. Below it the body in markdown, with the template headings in bold and acceptance criteria as `- [ ]`. Close with the question whether epic and priority fit and whether to create the ticket as shown.

## Worked example (User Story, shortened)

**Als** Handwerker
**möchte ich** im Warenkorb und Checkout den Preis sehen, der zu meinem Wunschlieferdatum gilt,
**damit** der angezeigte Preis mit meiner Auftragsbestätigung und Rechnung übereinstimmt.

**Problem:** Mit der neuen Preisliste hängt der Preis vom Lieferdatum ab. Der Shop übergibt das Wunschlieferdatum bisher nicht im Order Simulate. Deshalb kommt im Zweifel der falsche Preis zurück.

**Akzeptanzkriterien**
- [ ] Hat der Kunde ein Wunschlieferdatum gewählt, enthält jeder Order-Simulate-Aufruf dieses Datum.
- [ ] Ändert der Kunde das Wunschlieferdatum, löst der Shop einen neuen Order Simulate aus und zeigt die aktualisierten Preise an.

**Abgrenzungskriterien**
Gilt nur für den Order Simulate im Checkout. Artikelliste und Produktdetailseite fassen wir nicht an.
