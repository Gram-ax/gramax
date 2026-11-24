# Storybook — Claude context

Stories for the shared frontend. Its own workspace: nothing here ships with the apps.

## Run and look

- `cd storybook && bun run dev` — port 6006. In a worktree take a port of its block: `bunx storybook dev -p <port> --no-open --exact-port --ci`. From the Claude desktop app: an entry `storybook-<N>` in the workspace `.claude/launch.json`.
- One story without the manager UI: `http://localhost:<port>/iframe.html?id=<id>&viewMode=story`. The id is the title and the export in kebab case: title `core/extensions/agent/panel/ChatFooter`, export `WorkspaceSkillAttached` → `core-extensions-agent-panel-chatfooter--workspace-skill-attached`.
- The first open of a story may reload once while Vite optimizes a new dependency.
- A failed render prints the whole page into the console. Look at the screenshot first; read the console with a small limit.

## Where things live

- A story sits next to its component: `core/**/<Component>.stories.tsx`, title = its path without `components/`.
- Shared fixtures and helpers: `storybook/support/`, imported as `@sb/<file>`.
- **A helper a second story needs moves to `storybook/support/`, and gets a line in the table below.** Do not copy a decorator from one story into another.
- The shell around every story is `.storybook/decorators/withAppShell.tsx`: theme, interface language, tooltips, toasts, and a page context that holds only the app version.

## What this build is, and what follows

- `getExecutingEnvironment()` is `web`: `usePlatform().isWeb`, the agent runs in `full` mode.
- The frontend modules are the portal's, so **every API request goes through `fetch`**. There is no server and no in-browser backend: answer the requests with `withApi` / `useApi` from `@sb/harness`.
- Stub and set state **during render, not in an effect**: the effects of the component under the decorator run first, and they fetch and read stores first.

## Contexts a story must bring

The shell gives almost nothing, and a missing provider fails the render. Known needs:

| A component that… | needs |
|---|---|
| reads `PageDataContextService.value.conf.*` | its own `PageDataContextService.Provider` with those `conf` fields |
| calls the API (`useApi`, `FetchService`) | `ApiUrlCreatorService.Provider` and `withApi` routes |
| checks a permission (`PermissionService.useCheckPermission`) | `PermissionService.Init` — without it the hook throws |
| reads a zustand store (`ChatStore`, the healthcheck store) | the store set in a decorator, during render |
| lives in a floating panel or checks that one is open | `useFloatingPanelStore.getState().registerPanel(...)`, then `setIsOpen` — an unregistered panel does not open |
| belongs to the workspace tools (shared materials) | `WorkspaceToolsRoot` mounted and `workspaceTools/getState` answered. Outside the feature folder import only `@ext/workspaceTools` and `@ext/workspaceTools/components`, never its store |

## Menus, popovers, dialogs

- A dialog is shown open by its story (`withDialog` from `@sb/harness`).
- A menu is opened by the story's `play` function (`storybook/test`): click the trigger; for a submenu focus its trigger and press `{ArrowRight}`. Menus render in a portal — query `canvasElement.ownerDocument.body`, not the canvas.
- Leave the menu room in the story's layout on the side it opens to.

## Helpers in `storybook/support/`

| Import | What it gives |
|---|---|
| `@sb/harness` | `makeError`, `makeCause`, `makeHttpCause`, `makeLibGit2Cause` — errors as the app builds them; `DialogShell`, `withDialog`; `withApi(routes)` / `useApi(routes)` — answers `/api/<command>` with JSON, keyed by the command path. A request without a route goes to the network. For a pending or failed response write the stub in the story (see `LfsMigrationDialog.stories.tsx`) |
| `@sb/errorCatalog` | every error the app shows, for the catalog story |
| `@sb/agentChat` | `withChatServer({ tools, workspaceSkills, catalogSkills })` — the chat of one catalog: its contexts, the open chat panel, the shared materials and the skills the server answers with; fixtures `CATALOG_SKILLS`, `WORKSPACE_SKILLS`, `toolsReady()`, `TOOLS_OFF` |

## Gate

Stories and helpers are type-checked by the root `bun run tsc --incremental false` and linted by `bun run lint:ref`. There are no tests of stories: open each story you added or changed and look at it.
