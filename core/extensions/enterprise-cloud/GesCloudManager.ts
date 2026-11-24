import type { EnterpriseCloudConfig } from "@app/config/AppConfig";
import type YamlFileConfig from "@core/utils/YamlFileConfig";
import type { AppConfigWithGesCloud } from "@ext/enterprise-cloud/config/AppConfigWithGesCloud";
import { Level, trace } from "@ext/loggers/opentelemetry";
import { getExecutingEnvironment } from "../../../app/resolveModule/env";
import { GesCloudApi, type GesCloudUserWithPermissions } from "./GesCloudApi";
import { updateGesCloudUrl } from "./logic/GesCloudUrl/GesCloudUrlUtils";

const CLOUD_INSTANCE_URL_TIMEOUT_MS = 10_000;
const CLOUD_INSTANCE_URL_RETRY_MS = 5 * 60_000;

export class GesCloudManager {
	private _desktopAppUrl: Promise<string | undefined> | undefined;
	private _desktopAppUrlFailedAt: number | undefined;

	constructor(
		private readonly _defaultConfig: EnterpriseCloudConfig,
		private readonly _config?: YamlFileConfig<AppConfigWithGesCloud>,
	) {}

	async getConfig(): Promise<EnterpriseCloudConfig> {
		// Every page load reads this config; without access to gram.ax the request hangs until its timeout.
		if (getExecutingEnvironment() === "tauri") void this._syncDesktopAppUrl().catch(() => {});
		return this._getConfig();
	}

	isEnabled(): boolean {
		return this._getConfig().url && this._getConfig().enabled;
	}

	@trace({ level: Level.Important })
	disable() {
		return this._updateConfig({ enabled: false });
	}

	@trace({ level: Level.Important })
	enable() {
		return this._updateConfig({ enabled: true });
	}

	@trace({ level: Level.Important })
	async initEnabled(defaultEnabled: boolean) {
		if (!this._getConfig().url) return;
		if (this._config?.inner?.()?.cloud?.enabled !== undefined) return;
		await this._updateConfig({ enabled: defaultEnabled });
	}

	@trace({ level: Level.Important })
	setGesCloudUrl(gesCloudUrl: string) {
		return this._updateConfig({ url: gesCloudUrl });
	}

	/** Who the app opens as while Gramax Cloud cannot be reached: the user it described last time. */
	getLastUser(): GesCloudUserWithPermissions | undefined {
		return this._config?.inner?.()?.cloudUser;
	}

	async saveLastUser(user: GesCloudUserWithPermissions | undefined) {
		if (!this._config || JSON.stringify(user) === JSON.stringify(this.getLastUser())) return;
		if (user) this._config.set("cloudUser", user);
		else this._config.delete("cloudUser");
		await this._config.save();
	}

	private _getConfig(): EnterpriseCloudConfig {
		return {
			...this._defaultConfig,
			...(this._config?.inner?.()?.cloud ?? {}),
		};
	}

	getDesktopAppUrl(): Promise<string | undefined> {
		const retryDue =
			this._desktopAppUrlFailedAt !== undefined &&
			Date.now() - this._desktopAppUrlFailedAt >= CLOUD_INSTANCE_URL_RETRY_MS;
		if (!this._desktopAppUrl || retryDue) this._desktopAppUrl = this._fetchDesktopAppUrl();
		return this._desktopAppUrl;
	}

	private async _fetchDesktopAppUrl(): Promise<string | undefined> {
		this._desktopAppUrlFailedAt = undefined;
		const url = await GesCloudApi.getCloudInstanceUrl(AbortSignal.timeout(CLOUD_INSTANCE_URL_TIMEOUT_MS));
		if (!url) this._desktopAppUrlFailedAt = Date.now();
		return url;
	}

	private async _syncDesktopAppUrl(): Promise<void> {
		const actualUrl = await this.getDesktopAppUrl();
		if (!actualUrl) return;

		const updateResult = updateGesCloudUrl(actualUrl, this._getConfig().url);
		if (updateResult.updated) await this._applyDesktopAppUrl(updateResult.newGesCloudUrl);
	}

	@trace({ level: Level.Important })
	private _applyDesktopAppUrl(gesCloudUrl: string) {
		return this._updateConfig({ url: gesCloudUrl });
	}

	private _updateConfig(config: EnterpriseCloudConfig) {
		const currentConfig = this._config?.inner?.() ?? ({} as AppConfigWithGesCloud);
		this._config?.set("cloud", { ...currentConfig.cloud, ...config });
		return this._config?.save();
	}
}
