import { getDeps } from "./core";

export const PlatformEnvironments = {
	Web: "web",
	Desktop: "tauri",
	DocPortal: "docportal",
	Static: "static",
	StaticCli: "cli",
} as const;

export type PlatformEnvironmentKey = keyof typeof PlatformEnvironments;

export const isPlatform = (platform: PlatformEnvironmentKey): boolean => getDeps().isPlatform(platform);
