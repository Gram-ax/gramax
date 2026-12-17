import type { ModulithService } from "@ext/serach/modulith/ModulithService";

/** Drain pending index writes and stop workers before replacing the app or removing its files. */
export const stopSearchApp = async (): Promise<void> => {
	if (!global.app) return;
	const app = await global.app;
	const service: ModulithService = Reflect.get(app.searcherManager.getSearcher(), "_service");
	await service.terminate();
	delete global.app;
	delete global.commands;
	delete global.config;
};
