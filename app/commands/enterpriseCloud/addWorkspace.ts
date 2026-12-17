import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import { EnterpriseErrorCode } from "@ext/enterprise/errors/getEnterpriseErrors";
import type UserSettings from "@ext/enterprise/types/UserSettings";
import { GesCloudApi } from "@ext/enterprise-cloud/GesCloudApi";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import t from "@ext/localization/locale/translate";
import User from "@ext/security/logic/User/User";
import type UserInfo from "@ext/security/logic/User/UserInfo";
import { YamlSettingsStore } from "@ext/settings/logic/SettingsStore";
import { Level } from "@ext/settings/logic/settings";
import type { ClientWorkspaceConfig } from "@ext/workspace/WorkspaceConfig";
import { Command } from "../../types/Command";
import { applyCloudWorkspace } from "./applyCloudWorkspace";

const configErrorTitle = { titleTemplate: { key: "enterprise.config-error-title", values: {} } };

const addWorkspace: Command<{ ctx: Context }, UserSettings> = Command.create({
	path: "enterpriseCloud/addWorkspace",

	middlewares: [new DesktopModeMiddleware()],

	kind: ResponseKind.json,

	async do({ ctx }) {
		const { wm, amp, enterpriseCloudManager } = this._app;
		const gesCloudUrl = (await enterpriseCloudManager.getConfig()).url;
		if (!gesCloudUrl) throw new DefaultError(t("enterprise.config-error"), null, configErrorTitle);

		const gesApi = new GesCloudApi(gesCloudUrl);
		const { data: userSettings, cause: userSettingsCause } = await gesApi.getUserSettings();

		if (!userSettings)
			throw new DefaultError(t("enterprise.user-not-found"), userSettingsCause, {
				titleTemplate: { key: "enterprise.user-not-found-title", values: {} },
			});
		if (!userSettings.workspace) throw new DefaultError(t("enterprise.config-error"), null, configErrorTitle);

		const path = wm.defaultPath().parentDirectoryPath.join(new Path(userSettings.workspace.id)).toString();
		const existWorkspace = wm.workspaces().find((workspace) => workspace.path === path);

		if (existWorkspace && !existWorkspace.enterpriseCloud?.url) {
			throw new DefaultError(
				t("enterprise.workspace-exists"),
				null,
				{ errorCode: EnterpriseErrorCode.WorkspaceExist, workspacePath: existWorkspace.path },
				true,
				t("enterprise.workspace-exists-title"),
			);
		}

		const enterpriseWorkspace = userSettings.workspace;
		const workspaceConfig: ClientWorkspaceConfig = {
			path,
			id: enterpriseWorkspace.id,
			name: enterpriseWorkspace.name,
			icon: enterpriseWorkspace.icon,
			sections: enterpriseWorkspace.sections,
			services: enterpriseWorkspace.services,
			toolsRepository: userSettings.toolsRepository,
			enterpriseCloud: {
				url: gesCloudUrl,
			},
			git: {
				lfs: enterpriseWorkspace.git?.lfs ?? enterpriseWorkspace.lfs,
			},
		};

		if (!existWorkspace) await this._commands.workspace.create.do({ config: workspaceConfig });
		// workspace.create merges an existing workspace.yaml on disk over the defaults, so edit always writes the
		// current cloud config (e.g. enterpriseCloud.url after switching environments or organizations).
		await this._commands.workspace.edit.do({ data: { ...workspaceConfig } });
		if (existWorkspace) await wm.setWorkspace(path);
		await applyCloudWorkspace(this._app, path, enterpriseWorkspace);

		await this._app.settings.set(
			new YamlSettingsStore(wm.getWorkspaceConfig(path).config),
			Level.workspace,
			"services.web-editor.endpoint",
			enterpriseWorkspace.webEditorUrl ?? null,
		);

		await this._commands.storage.sourceData.setSourceData.do({ ctx, ...userSettings.source });

		const sourceData = userSettings.source;
		const userInfo: UserInfo = { mail: sourceData.userEmail, name: sourceData.userName, id: sourceData.userEmail };
		const user = new User(true, userInfo);
		amp.current().setUser(ctx.cookie, user);

		return userSettings;
	},

	params(ctx) {
		return { ctx };
	},
});

export default addWorkspace;
