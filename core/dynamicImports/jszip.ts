import { createDynamicImport } from "./createDynamicImport";

export const jszip = createDynamicImport<typeof import("jszip")>({
	skipPreload: true,
	importFunction: () => import("jszip").then((m) => m.default),
});

export default jszip;
