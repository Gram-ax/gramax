import { isServerMode } from "@app/resolveModule/env";
import { XxHash } from "@core/Hash/Hasher";
import asyncUtils from "@core/utils/asyncUtils";
import { svgToBase64 } from "@core/utils/CustomLogoDriver";
import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import type { EnterpriseWorkspaceConfig } from "@ext/enterprise/types/UserSettings";
import { calcTemplatesHash } from "@ext/enterprise/utils/calcTemplatesHash";
import { Level, logError, traced } from "@ext/loggers/opentelemetry";
import Theme from "@ext/Theme/Theme";
import type { TemplateAsset } from "@ext/workspace/assets/TemplateAsset";
import {
	contentWidgetIds,
	validWidgetDocuments,
	widgetDocumentsHashInput,
} from "@ext/workspace/layout/widgetDocuments";
import { isWidgetResourceName } from "@ext/workspace/layout/widgetFiles";
import { resolveWorkspaceLayout } from "@ext/workspace/layout/workspaceLayout";
import { calcPluginsHash } from "@plugins/core/calcPluginsHash";
import { PluginSyncError } from "@plugins/core/PluginsAsset";
import { Workspace } from "../workspace/Workspace";
import applyWorkspaceGit from "./utils/applyWorkspaceGit";
import applyWorkspaceServiceSettings from "./utils/applyWorkspaceServiceSettings";

export class EnterpriseWorkspace extends Workspace {
	private _updateInterval: number = 1000 * 60 * 5; // 5 minutes
	private _configHash: string = "";
	private _searchSynonyms: string[][] = [];

	async config(forceUpdate = false) {
		await this._updateConfig(forceUpdate);
		return this._config.inner();
	}

	// Kept in memory, not in the config: the config reaches every page and the desktop disk.
	searchSynonyms(): string[][] {
		return this._searchSynonyms;
	}

	getGesUrl() {
		return this._config.get("enterprise")?.gesUrl;
	}

	private async _updateConfig(forceUpdate = false) {
		if (this._config.get("enterprise")?.lfs) {
			this._config.set("git", {
				lfs: this._config.get("git")?.lfs,
			});
		}

		if (!forceUpdate) {
			const timeDiff = Date.now() - this._updateInterval;
			if (Number(this._config.get("enterprise")?.lastUpdateDate) > timeDiff) {
				return;
			}
		}

		const gesUrl = this.getGesUrl();
		this._config.set("enterprise", {
			...this._config.get("enterprise"),
			lastUpdateDate: Date.now(),
		});

		const [customCss, { light: lightIconData, dark: darkIconData }] = await Promise.all([
			this._assets.style.getContent(),
			this._assets.logo.getAll(),
		]);
		const logo = lightIconData ? Buffer.from(lightIconData.split(",")[1], "base64").toString() : null;
		const logoDark = darkIconData ? Buffer.from(darkIconData.split(",")[1], "base64").toString() : null;

		const wordTemplatesFileNames = await this._assets.wordTemplates.list();
		const wordTemplates = [];
		for (const fileName of wordTemplatesFileNames) {
			const buffer = await this._assets.wordTemplates.getContent(fileName);
			wordTemplates.push({
				title: fileName,
				bufferBase64: buffer?.toString("base64") ?? "",
			});
		}
		const pdfTemplates = [];
		const pdfTemplatesFileNames = await this._assets.pdfTemplates.list();
		for (const fileName of pdfTemplatesFileNames) {
			const buffer = await this._assets.pdfTemplates.getContent(fileName);
			pdfTemplates.push({
				title: fileName,
				bufferBase64: buffer?.toString("base64") ?? "",
			});
		}
		const plugins = await this._assets.plugins.getAll().catch(() => undefined);
		const baseHasher = XxHash.hasher();

		baseHasher.hash({
			name: this._config.get("name"),
			webEditorUrl: this._config.get("webEditorUrl"),
			services: this._config.get("services"),
			layout: resolveWorkspaceLayout(this._config.inner()).items,
			style: {
				css: customCss,
				logo,
				logoDark,
			},
			modules: this._config.get("enterprise")?.modules,
			lfs: this._config.get("git")?.lfs ?? this._config.get("enterprise")?.lfs,
			toolsRepository: this._config.get("toolsRepository"),
			searchSynonyms: this._searchSynonyms.length ? JSON.stringify(this._searchSynonyms) : undefined,
		});
		const widgetResourcesEnabled = this._config.get("enterprise")?.widgetResourcesEnabled;
		if (widgetResourcesEnabled !== undefined) baseHasher.hash({ widgetResourcesEnabled });
		baseHasher.hash(calcTemplatesHash(wordTemplates));
		baseHasher.hash(calcTemplatesHash(pdfTemplates));
		if (plugins) baseHasher.hash(calcPluginsHash(plugins.plugins));
		const widgetsHash = this._config.get("enterprise")?.widgetsHash;
		if (widgetsHash !== undefined) baseHasher.hash(widgetsHash);
		const errorCheck = this._config.get("errorCheck");
		if (errorCheck && Object.keys(errorCheck).length) baseHasher.hash(errorCheck);

		this._configHash = baseHasher.finalize().toString();

		// A failed plugin write can leave the same hash (for example, only its locale was missing).
		const configHash =
			!plugins || plugins.errors?.length || this._config.get("enterprise")?.pluginSyncFailures?.length
				? undefined
				: this._configHash;
		const getConfigPromise = new EnterpriseApi(gesUrl).getClientWorkspace(configHash, isServerMode());
		let config: EnterpriseWorkspaceConfig | undefined;
		try {
			config = await Promise.race([
				getConfigPromise,
				new Promise<undefined>((_, reject) =>
					setTimeout(() => reject(new Error("Timeout waiting for EnterpriseApi.getClientWorkspace")), 10000),
				),
			]);
		} catch (err) {
			logError("enterprise-workspace-config-timeout", err);
			return;
		}
		if (!config) {
			return;
		}

		// The layout must not name text blocks whose files did not arrive: keep the previous config until the next update.
		const widgetsSynced = await traced("enterprise-widgets-sync", { level: Level.Important }, () =>
			this._updateWidgets(config),
		).then(
			() => true,
			() => false,
		);
		if (!widgetsSynced) return;
		this._config.set("name", config.name);
		this._config.set("icon", config.icon);
		const localLayout = resolveWorkspaceLayout(this._config.inner());
		const remoteLayout = resolveWorkspaceLayout(config);
		this._config.set("layout", {
			items: remoteLayout.items,
			...(localLayout.personal ? { personal: localLayout.personal } : {}),
		});
		this._config.delete("groups");
		this._config.delete("sections");
		this._config.delete("personalSections");
		this._config.set("enterprise", {
			...this._config.get("enterprise"),
			modules: config.modules,
		});
		// No field: this GES is older or could not read the dictionary; the last one stays.
		if (isServerMode() && config.searchSynonyms) this._searchSynonyms = config.searchSynonyms;
		this._config.set("git", applyWorkspaceGit(this._config.get("git"), config));
		const previousServices = {
			services: this._config.get("services"),
			webEditorUrl: this._config.get("webEditorUrl"),
		};
		if (config.services) this._config.set("services", config.services);
		this._config.set("webEditorUrl", config.webEditorUrl);
		this._config.set(
			"settings",
			applyWorkspaceServiceSettings(this._config.get("settings"), previousServices, config),
		);
		this._config.set("toolsRepository", config.toolsRepository);
		this._config.set("errorCheck", config.errorCheck);

		config.style?.css ? await this._assets.style.setContent(config.style.css) : await this._assets.style.delete();
		config.style?.logo
			? await this._assets.logo.set(Theme.light, svgToBase64(config.style.logo))
			: await this._assets.logo.delete(Theme.light);

		config.style?.logoDark
			? await this._assets.logo.set(Theme.dark, svgToBase64(config.style.logoDark))
			: await this._assets.logo.delete(Theme.dark);

		// A plugin or template that cannot be written must not fail every page load: the rest of the config still applies.
		if (config?.plugins && Array.isArray(config.plugins)) {
			const plugins = config.plugins;
			let pluginSyncFailures: string[] | "all" | undefined;
			try {
				await traced("enterprise-plugins-sync", { level: Level.Important }, () =>
					this._assets.plugins.sync(plugins),
				);
			} catch (error) {
				pluginSyncFailures = error instanceof PluginSyncError ? error.pluginIds : "all";
			}
			const enterprise = this._config.get("enterprise");
			if (enterprise && (pluginSyncFailures || enterprise.pluginSyncFailures)) {
				this._config.set("enterprise", { ...enterprise, pluginSyncFailures });
			}
		}
		await traced("enterprise-templates-sync", { level: Level.Important }, () =>
			this._updateTemplates(config),
		).catch(() => undefined);
		await this._config.save();

		await this.events.emit("config-updated", {});
	}

	private async _updateWidgets(config: EnterpriseWorkspaceConfig) {
		const {
			widgetsHash,
			widgetResourcesEnabled: previousCapability,
			widgetResourceVersions,
			...enterprise
		} = this._config.get("enterprise") ?? {};
		const { widgets, widgetResourcesEnabled } = config;
		if (widgets === undefined) {
			if (widgetsHash !== undefined || previousCapability !== undefined || widgetResourceVersions !== undefined)
				this._config.set("enterprise", enterprise);
			return;
		}

		const binary = typeof widgetResourcesEnabled === "boolean";
		const remote = resolveWorkspaceLayout(config);
		const documents = widgets.map(({ id, markdown }) => ({ id, markdown, resources: {} }));
		if (!validWidgetDocuments(documents, remote.items)) throw new Error("Invalid shared widget files");
		if (
			!widgets.every(
				({ resources }) =>
					resources &&
					typeof resources === "object" &&
					!Array.isArray(resources) &&
					Object.entries(resources).every(
						([name, version]) =>
							typeof version === "string" &&
							(!binary || (isWidgetResourceName(name) && /^version:[\w:-]{1,160}$/.test(version))),
					),
			)
		)
			throw new Error("Invalid shared widget resource versions");
		const local = resolveWorkspaceLayout(this._config.inner());
		const sharedIds = contentWidgetIds(local.items);
		if (documents.length || sharedIds.length)
			await this._assets.widgets.sync(documents, sharedIds, [
				...contentWidgetIds(remote.items),
				...contentWidgetIds(local.personal?.items ?? []),
			]);
		if (binary && previousCapability === undefined)
			for (const { id, resources } of widgets)
				await this._assets.widgets.deleteResources(id, Object.keys(resources));

		this._config.set("enterprise", {
			...enterprise,
			...(binary && {
				widgetResourcesEnabled,
				widgetResourceVersions: Object.fromEntries(widgets.map(({ id, resources }) => [id, resources])),
			}),
			// Use the original response so hashes also match older GES servers that include attachment bytes.
			...(widgets.length ? { widgetsHash: XxHash.single(widgetDocumentsHashInput(widgets)) } : {}),
		});
	}

	private async _updateTemplates(config: EnterpriseWorkspaceConfig) {
		await this._updateTemplatesOfType(config.wordTemplates ?? [], this._assets.wordTemplates, "base64");
		await this._updateTemplatesOfType(config.pdfTemplates ?? [], this._assets.pdfTemplates, "base64");
	}

	private async _updateTemplatesOfType(
		newTemplates: { title: string; bufferBase64: string }[],
		templateAsset: TemplateAsset,
		encoding: "base64" | "utf-8",
	) {
		const prevTemplates = await templateAsset.list();

		// Remove templates that are no longer present
		const templatesToRemove = prevTemplates.filter((t) => !newTemplates.find((nt) => nt.title === t));
		if (templatesToRemove.length > 0) {
			await templateAsset.delete(templatesToRemove);
		}

		// fetch().json() (from EnterpriceApi.getClientWorkspace()) in Jest can return arrays with different prototype
		//   so Array.prototype.forEachAsync doesn't work
		// Probably related to Node vm contexts, like fetch().json() runs in its own context
		//   while we modify Array.prototype in our test script context (created by Jest)
		await asyncUtils.forEachConcurrent(newTemplates, async (template) => {
			const existingContent = await templateAsset.getContent(template.title);

			if (!existingContent) {
				await templateAsset.add([
					{
						name: template.title,
						buffer: Buffer.from(template.bufferBase64, encoding),
					},
				]);
				return;
			}

			const newTemplateBuffer = Buffer.from(template.bufferBase64, encoding);
			const existingHash = XxHash.hasher().hash(existingContent).finalize();
			const newHash = XxHash.hasher().hash(newTemplateBuffer).finalize();
			const needUpdate = existingHash !== newHash;
			if (!existingContent) {
				await templateAsset.add([
					{
						name: template.title,
						buffer: Buffer.from(template.bufferBase64, encoding),
					},
				]);
				return;
			}

			if (!needUpdate) return;

			await templateAsset.add([{ name: template.title, buffer: newTemplateBuffer }]);
		});
	}
}
