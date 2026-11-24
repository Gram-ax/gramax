import { span } from "@ext/loggers/opentelemetry";
import type { PluginContext, PluginProps, Plugin as PluginSdk } from "@gramax/sdk";
import type { Extension as ExtensionSDK } from "@gramax/sdk/editor";
import type { PluginEventMap, PluginEventName } from "@gramax/sdk/events";
import type { MenuModifier } from "@gramax/sdk/ui";
import type { PluginContainer } from "@plugins/core/PluginContainer";
import { ServiceKey } from "@plugins/core/ServiceKey";
import { getDeps } from "./core";

export abstract class Plugin implements PluginSdk {
	pluginId: string = "";
	private _ctx?: PluginContext;
	private _container: PluginContainer;

	// biome-ignore lint/complexity/noUselessConstructor: matches @gramax/sdk Plugin interface signature
	constructor(_options?: PluginProps) {}

	abstract onload(): void | Promise<void>;
	onunload(): void {}

	get ctx(): PluginContext {
		if (!this.pluginId) {
			throw new Error(
				`Plugin.ctx accessed before initialization. Use ctx only inside onload(), not in the constructor.`,
			);
		}

		if (!this._ctx) {
			this._ctx = {
				commands: {
					execute: <TResult = unknown>(path: string, args?: unknown): Promise<TResult> => {
						const localHandler = this._container.get(ServiceKey.Commands).find(path);
						if (localHandler) {
							const ctx = { commands: getDeps().commands, app: getDeps().app };
							return localHandler(args, ctx) as Promise<TResult>;
						}
						return getDeps().commands.execute<TResult>(path, args);
					},
					register: (path, handler) =>
						this._container.get(ServiceKey.Commands).register(this.pluginId, path, handler),
				},
				events: {
					on: (event, handler) => this.addEvent(event, handler),
				},
				ui: {
					menus: {
						registerModifier: (modifier) => this.registerMenuModifier(modifier),
					},
				},
			};
		}

		return this._ctx;
	}

	// biome-ignore lint/style/useNamingConvention: runtime loader expects this method name
	_setContainer(pluginId: string, container: PluginContainer): void {
		this.pluginId = pluginId;
		this._container = container;
	}

	// biome-ignore lint/style/useNamingConvention: runtime loader calls this instead of onunload() directly
	_unload(): void {
		try {
			this.onunload();
		} catch (error) {
			span()?.recordException(error as Error);
		}

		this._ctx = undefined;
	}

	/** @deprecated Use this.ctx.* instead */
	registerExtension(extension: ExtensionSDK): void {
		this._container.get(ServiceKey.Extensions).registerExtension(this.pluginId, extension);
	}

	/** @deprecated Use this.ctx.ui.menus.registerModifier() instead */
	registerMenuModifier(modifier: MenuModifier): void {
		this._container.get(ServiceKey.Menus).registerModifier(this.pluginId, modifier);
	}

	/** @deprecated Use this.ctx.events.on() instead */
	addEvent<E extends PluginEventName>(event: E, handler: PluginEventMap[E]): void {
		this._container.get(ServiceKey.Events).registerEvent(this.pluginId, event, handler);
	}
}
