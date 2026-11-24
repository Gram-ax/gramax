import PlatformService from "@core-ui/ContextServices/PlatformService";

export const usePlatform = () => {
	const Environment = PlatformService.value;

	const isWeb = Environment === "web";
	const isTauri = Environment === "tauri";
	const isStaticCli = Environment === "cli";
	const isStatic = Environment === "static";
	const isDocportal = Environment === "docportal";

	return {
		isWeb,
		isTauri,
		isDocportal,
		isStaticCli,
		isStatic,
		environment: Environment,
	};
};
