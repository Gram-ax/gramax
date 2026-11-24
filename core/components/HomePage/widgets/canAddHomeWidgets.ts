export const canAddHomeWidgets = (ctx: {
	isCloudWorkspace: boolean;
	cloudWidgetStorageConfigured?: boolean;
}): boolean => !ctx.isCloudWorkspace || ctx.cloudWidgetStorageConfigured === true;
