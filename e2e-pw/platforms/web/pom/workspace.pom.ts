import type { ClientWorkspaceConfig, WorkspaceConfig } from "@gramax/core/extensions/workspace/WorkspaceConfig";
import { expect } from "@playwright/test";
import type { PlaywrightPage } from "@shared-pom/page";
import { evaluateOnApp } from "@utils/app";

export type WorkspaceInfo = {
	current: WorkspaceConfig;
	workspaces: ClientWorkspaceConfig[];
};

export class WorkspacePom {
	static readonly SwitchWorkspaceTriggerTestId = "switch-workspace";

	constructor(private _page: PlaywrightPage) {}

	// Все три читают состояние приложения, а не DOM, поэтому автоожидания Playwright тут нет.
	// Одноразовое чтение ловит момент до переключения: на CI это выглядело как «создали Test Space,
	// а активным остался Default Space». Ретраим само чтение.
	async assertCurrentWorkspace(config: Partial<WorkspaceConfig>) {
		await expect(async () => {
			const { current } = await this._info();
			expect(current).toMatchObject(config);
		}).toPass();
	}

	async assertHasCatalogs(catalogs: string[]) {
		await expect(async () => {
			expect(await this._catalogs()).toEqual(catalogs);
		}).toPass();
	}

	async assertWorkspaces(configs: Partial<ClientWorkspaceConfig>[]) {
		await expect(async () => {
			const { workspaces } = await this._info();

			expect(workspaces).toHaveLength(configs.length);

			for (let i = 0; i < configs.length; i++) {
				expect(workspaces[i]).toMatchObject(configs[i]!);
			}
		}).toPass();
	}

	private async _catalogs(): Promise<string[]> {
		return await evaluateOnApp(
			this._page,
			async () => {
				const { wm } = await window.app!;
				return Array.from(wm.current().getAllCatalogs().keys());
			},
			undefined,
		);
	}

	private async _info(): Promise<WorkspaceInfo> {
		return await evaluateOnApp(
			this._page,
			async () => {
				const { wm } = await window.app!;
				const workspaces = wm.workspaces();
				const current = await wm.current().config();
				return { current, workspaces };
			},
			undefined,
		);
	}
}
