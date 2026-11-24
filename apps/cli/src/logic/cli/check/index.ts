import { getConfig } from "@app/config/AppConfig";
import getApp from "@app/node/app";
import getCommands from "@app/node/commands";
import DiskFileProvider from "@core/FileProvider/DiskFileProvider/DiskFileProvider";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import { type CatalogErrorGroup, CatalogErrorGroups } from "@core/FileStructue/Catalog/CatalogErrorGroups";
import type { CatalogErrors } from "@ext/healthcheck/logic/Healthcheck";
import { ContentLanguage } from "@ext/localization/core/model/Language";
import { addEvent, traced } from "@ext/loggers/opentelemetry";
import { Level } from "@ext/loggers/opentelemetry/span";
import chalk from "chalk";
import { basename, resolve } from "path";
import ChalkLogger from "../../../utils/ChalkLogger";
import { type CustomSuccessLog, logStepWithErrorSuppression } from "../utils/logger";
import { checkExistsPath, getPathWithExtension, setRootPath } from "../utils/paths";
import { ChalkFileLogger } from "./ChalkFileLogger";
import { type CheckOptions, defaultCheckName } from "./command";

type errorsType = Record<keyof typeof CatalogErrorGroups, string[]>;

/** Printed, but not counted: a build must not start failing on catalogs that built before this group existed. */
const NON_FAILING_GROUPS: string[] = [CatalogErrorGroups.title.type];

enum ErrorMessages {
	title = "Missing title",
	images = "Incorrect image path",
	links = "Incorrect link path",
	icons = "Incorrect icon name",
	diagrams = "Incorrect diagram path",
	unsupported = "Unsupported element",
	markup = "Incorrect syntax",
	comments = "Unlinked comments",
	aliases = "Conflicting path",
}

interface ResourceError {
	title: string;
	logicPath: string;
	editorLink: string;
	errors: errorsType;
}

type TransformedCatalogErrors = { totalErrors: number; totalWarnings: number; resourcesErrors: ResourceError[] };
type TransformCatalogErrorsFn = (catalogErrors: CatalogErrors, checkComments: boolean) => TransformedCatalogErrors;

export const transformCatalogErrors: TransformCatalogErrorsFn = (catalogErrors, checkComments) => {
	const groupedByLogicPath = new Map<string, ResourceError>();
	let totalErrors = 0;
	let totalWarnings = 0;

	for (const [groupKey, errors] of Object.entries(catalogErrors)) {
		if (groupKey === CatalogErrorGroups.comments.type && !checkComments) continue;
		for (const error of errors) {
			const { logicPath, title, editorLink, value, hint } = error.args;

			if (!groupedByLogicPath.has(logicPath)) {
				groupedByLogicPath.set(logicPath, {
					title,
					logicPath,
					editorLink,
					errors: Object.fromEntries(Object.keys(catalogErrors).map((key) => [key, []])) as errorsType,
				});
			}

			const resourceError = groupedByLogicPath.get(logicPath);
			resourceError.errors[groupKey].push(hint ? `${value} — ${hint}` : value);
			if (NON_FAILING_GROUPS.includes(groupKey)) totalWarnings++;
			else totalErrors++;
		}
	}

	return { totalErrors, totalWarnings, resourcesErrors: Array.from(groupedByLogicPath.values()) };
};

const getErrorContent = async (transformedCatalogErrors: TransformedCatalogErrors, catalog: Catalog, output: string) =>
	traced("CLI.check.report", async () => {
		const { totalErrors, totalWarnings, resourcesErrors } = transformedCatalogErrors;
		if (!resourcesErrors.length) return;
		const getArticlePath = (logicPath: string) => catalog.findArticle(logicPath, []).ref.path;

		const logger = output
			? new ChalkFileLogger(await getPathWithExtension(resolve(output), defaultCheckName))
			: ChalkLogger;
		const fp = new DiskFileProvider(getConfig().paths.data);

		resourcesErrors.map((resourceErrors) => {
			logger.log(`${fp.toAbsolute(getArticlePath(resourceErrors.logicPath))}`);
			Object.values(CatalogErrorGroups).map((errorGroup: CatalogErrorGroup) => {
				const errors = resourceErrors.errors[errorGroup.type];
				if (errors.length) {
					const color = NON_FAILING_GROUPS.includes(errorGroup.type) ? chalk.yellow : chalk.red;
					errors.map((e) => {
						addEvent("check.error", Level.Commands, {
							path: resourceErrors.logicPath,
							group: errorGroup.type,
							message: e,
						});
						logger.log(
							`${color(ErrorMessages[errorGroup.type] ?? errorGroup.message ?? errorGroup.type)}: ${e}`,
							{ indent: 1 },
						);
					});
				}
			});
			logger.log();
		});
		const failingFiles = resourcesErrors.filter((r) =>
			Object.entries(r.errors).some(([group, errors]) => errors.length && !NON_FAILING_GROUPS.includes(group)),
		).length;
		if (totalErrors) logger.log(`${totalErrors} problems found in ${failingFiles} files`, { prefix: "ERROR" });
		if (totalWarnings) logger.log(`${totalWarnings} warnings found`);
		if (logger instanceof ChalkFileLogger) await logger.close();
	});

const checkCatalog = async (catalogName: string, checkComments: boolean) => {
	const app = await getApp();
	const ctx = await app.contextFactory.fromWeb({
		language: ContentLanguage.en,
	});
	const commands = getCommands(app);
	const { errors } = await commands.healthcheck.do({ ctx, catalogName });
	const result = transformCatalogErrors(errors, checkComments);
	return result;
};

export const checkCommandFunction = async (options: CheckOptions) => {
	const fullPath = resolve(options.destination);
	await checkExistsPath(fullPath);

	const catalogName = basename(fullPath);
	setRootPath(fullPath);
	if (!(await check(catalogName, options.output))) process.exit(1);
};

export const check = async (catalogName: string, output?: string, checkComments = true) => {
	const app = await getApp();
	const wm = app.wm.current();
	const catalog = await wm.getContextlessCatalog(catalogName);
	const message = "Checking the catalog for errors";

	const customSuccessLog: CustomSuccessLog<TransformedCatalogErrors> = (result) => ({
		message,
		LogSymbol: result.totalErrors ? "ERROR" : "SUCCESS_EXT",
	});

	const transformedCatalogErrors = await logStepWithErrorSuppression(
		message,
		() => checkCatalog(catalogName, checkComments),
		customSuccessLog,
	);
	if (!transformedCatalogErrors.resourcesErrors.length) return true;
	ChalkLogger.log();
	await getErrorContent(transformedCatalogErrors, catalog, output);
	ChalkLogger.log();
	return !transformedCatalogErrors.totalErrors;
};
