import { ServiceKey } from "@plugins/core/ServiceKey";
import { PluginCommandRegistry, PluginLocaleRegistry } from "@plugins/registry";
import { PluginEventEmitter } from "@plugins/registry/PluginEventRegistry";
import { PluginExtensionRegistry } from "@plugins/registry/PluginExtensionRegistry";
import { PluginMenuRegistry } from "@plugins/registry/PluginMenuRegistry";

export interface ServiceMap {
	[ServiceKey.Extensions]: PluginExtensionRegistry;
	[ServiceKey.Locales]: PluginLocaleRegistry;
	[ServiceKey.Menus]: PluginMenuRegistry;
	[ServiceKey.Events]: PluginEventEmitter;
	[ServiceKey.Commands]: PluginCommandRegistry;
}

export class PluginContainer {
	private _extensions = new PluginExtensionRegistry();
	private _locales = new PluginLocaleRegistry();
	private _menus = new PluginMenuRegistry();
	private _events = new PluginEventEmitter();
	private _commands = new PluginCommandRegistry();

	get<K extends ServiceKey>(key: K): ServiceMap[K] {
		switch (key) {
			case ServiceKey.Extensions:
				return this._extensions as ServiceMap[K];
			case ServiceKey.Locales:
				return this._locales as ServiceMap[K];
			case ServiceKey.Menus:
				return this._menus as ServiceMap[K];
			case ServiceKey.Events:
				return this._events as ServiceMap[K];
			case ServiceKey.Commands:
				return this._commands as ServiceMap[K];
		}
	}

	clear(): void {
		this._extensions = new PluginExtensionRegistry();
		this._locales = new PluginLocaleRegistry();
		this._menus = new PluginMenuRegistry();
		this._events = new PluginEventEmitter();
		this._commands = new PluginCommandRegistry();
	}
}
