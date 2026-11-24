import type { ExtensionButtonProps, FormatterType } from "@gramax/sdk/editor";
import type { PlatformEnvironmentKey } from "@plugins/api/sdk/utilities";
import type { AnyExtension } from "@tiptap/core";
import type { MarkSpec, NodeSpec } from "@tiptap/pm/model";

import type { ReactElement } from "react";

export type PluginAssetKind = "style";

export interface PluginAssetFile {
	path: string;
	kind: PluginAssetKind;
	mimeType: "text/css";
	content: string;
}

export enum ExtensionType {
	MarkSchema = "markSchema",
	NodeSchema = "nodeSchema",
	Extension = "extension",
	Formatter = "formatter",
	Component = "component",
}

export type ExtensionTypeMapper = {
	[ExtensionType.MarkSchema]: MarkSpec;
	[ExtensionType.NodeSchema]: NodeSpec;
	[ExtensionType.Extension]: AnyExtension;
	[ExtensionType.Formatter]: FormatterType;
	[ExtensionType.Component]: (props: ExtensionButtonProps) => ReactElement;
};

export interface PluginMetadata {
	id: string;
	name: string;
	version: string;
	entryPoint: string;
	serverOnly?: boolean;
	styles?: string[];
	platform?: PlatformEnvironmentKey[];
	description?: string;
	author?: string;
	disabled: boolean;
	isBuiltIn?: boolean;
	icon?: string;
	navigateTo?: string;
	onSave?: (newSettings: unknown) => Promise<void>;
	engines?: {
		gramaxSdk?: string;
	};
}

export interface PluginData extends PluginConfig {
	blobUrl: string;
}

export interface PluginConfig {
	metadata: PluginMetadata;
	script: string;
	locale?: Record<string, Record<string, string>>;
	assets?: PluginAssetFile[];
}
