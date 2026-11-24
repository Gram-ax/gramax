import getApp from "@app/node/app";
import { type ReformatCount, type ReformatResult, reformatCatalog } from "@core/FileStructue/Catalog/reformatCatalog";
import { ContentLanguage } from "@ext/localization/core/model/Language";
import chalk from "chalk";
import { basename, resolve } from "path";
import ChalkLogger from "../../../utils/ChalkLogger";
import { checkExistsPath, setRootPath } from "../utils/paths";
import type { FormatOptions } from "./command";

const rowsOf = (result: ReformatResult): [string, ReformatCount][] => [
	["articles", result.tree],
	...Object.entries(result.byProvider),
];

const run = async (catalogName: string, dryRun: boolean) => {
	const app = await getApp();
	const ctx = await app.contextFactory.fromWeb({ language: ContentLanguage.en });
	const catalog = await app.wm.current().getCatalog(catalogName, ctx);

	return reformatCatalog(
		catalog,
		{
			parser: app.parser,
			formatter: app.formatter,
			parserContextFactory: app.parserContextFactory,
			sitePresenter: app.sitePresenterFactory.fromContext(ctx),
		},
		ctx,
		{ dryRun },
	);
};

const printCounts = (result: ReformatResult) => {
	const rows = rowsOf(result);
	const label = Math.max(...rows.map(([name]) => name.length));
	const written = Math.max(...rows.map(([, count]) => String(count.written).length));

	for (const [name, count] of rows) {
		ChalkLogger.log(`${name.padEnd(label)}  ${String(count.written).padStart(written)}/${count.read}`, {
			indent: 1,
		});
	}
};

const printSkipped = (result: ReformatResult) => {
	if (!result.skipped.length) return;

	ChalkLogger.log();
	ChalkLogger.log(
		`${result.skipped.length} ${result.skipped.length === 1 ? "file" : "files"} skipped -- Gramax could not read their markup:`,
	);
	for (const skipped of result.skipped) ChalkLogger.log(chalk.yellow(skipped.path), { indent: 1 });
};

const printCheck = (result: ReformatResult) => {
	if (!result.changed.length) {
		ChalkLogger.log("Every file follows the standard format");
		return true;
	}

	ChalkLogger.log(`${result.changed.length} files do not follow the standard format:`);
	for (const article of result.changed) ChalkLogger.log(chalk.yellow(article.path), { indent: 1 });
	return false;
};

export const formatCommandFunction = async (options: FormatOptions) => {
	const fullPath = resolve(options.destination);
	await checkExistsPath(fullPath);

	const catalogName = basename(fullPath);
	setRootPath(fullPath);

	if (options.check) {
		const result = await run(catalogName, true);
		const standard = printCheck(result);
		printSkipped(result);
		if (!standard) process.exit(1);
		return;
	}

	ChalkLogger.log(`Formatting ${options.destination}`);
	const startedAt = Date.now();
	const result = await run(catalogName, false);
	const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);

	printCounts(result);
	printSkipped(result);
	ChalkLogger.log();
	ChalkLogger.log(`${result.written} ${result.written === 1 ? "file" : "files"} rewritten in ${seconds}s`);

	if (result.skipped.length) process.exit(1);
};
