#!/usr/bin/env -S node --no-warnings

import { createRequire } from "node:module";
import { setNativeModule } from "@app/resolveModule/rustcall/cli";
import ErrorType from "@ext/errorHandlers/model/ErrorTypes";
import { Command } from "commander";
import type CliUserError from "./logic/CliUserError";
import { generateBuildCommand } from "./logic/cli/build/command";
import { generateCheckCommand } from "./logic/cli/check/command";
import { generateExportCommand } from "./logic/cli/export/command";
import { generateFormatCommand } from "./logic/cli/format/command";
import { generateImportYandexCommand } from "./logic/cli/import/command";
import { STEP_ERROR_NAME } from "./logic/cli/utils/logger";
import ChalkLogger from "./utils/ChalkLogger";

const program = new Command();

program.helpOption("-h, --help", "Display help for the command line tool");
program.helpCommand("help [command]", "Display help for a specific command");

generateBuildCommand(program);
generateCheckCommand(program);
generateExportCommand(program);
generateFormatCommand(program);
generateImportYandexCommand(program);

const origWrite = process.stderr.write.bind(process.stderr) as typeof process.stderr.write;
const uiKitError = "forwardRef render functions accept exactly two parameters";

const filterUiKitError = ((...args: Parameters<typeof origWrite>): ReturnType<typeof origWrite> => {
	const [str] = args;
	if (typeof str === "string" && str.includes(uiKitError)) return true;
	return origWrite(...args);
}) as typeof process.stderr.write;

process.stderr.write = filterUiKitError;

// Git for `build --versions` is the optional dependency `gramax-core-native` (apps/docportal/crates/gramax-core-native),
// published for linux-x64-glibc only. Wherever npm skipped it, the CLI runs without git, as it always has.
// By file, not by `main`: that one is left to the Next and docportal loaders of the same directory.
const loadNativeModule = () => {
	try {
		return createRequire(import.meta.url)("gramax-core-native/gramax-core.node");
	} catch {
		return null;
	}
};

const startCli = async () => {
	setNativeModule(loadNativeModule());
	const { default: packageInfo } = await import("./package.json", { with: { type: "json" } });
	const { name, description, version } = packageInfo;
	program.name(name).description(description).version(version);

	try {
		ChalkLogger.log();
		await program.parseAsync(process.argv);
	} catch (error) {
		ChalkLogger.setSilent(false);
		if (error instanceof Error) {
			const logErrorMessage = (text: string) => {
				ChalkLogger.log(text, {
					indent: error.name === STEP_ERROR_NAME ? 1 : 0,
					styles: ["red", "bold"],
				});
			};

			if ((error as CliUserError).type === ErrorType.CliUser) {
				const [title, ...details] = error.message.split("\n");
				ChalkLogger.log([title, ...details.map((line) => `   ${line}`)].join("\n"), {
					prefix: "ERROR",
					styles: ["red", "bold"],
				});
			} else {
				if (typeof error.cause === "string") logErrorMessage(error.cause);

				ChalkLogger.log();
				ChalkLogger.log(error.stack, { styles: ["red"] });
			}
		} else {
			ChalkLogger.log(`An unexpected error occurred: ${error}`, { styles: ["red", "bold"] });
		}
		ChalkLogger.log();
		process.exit(1);
	} finally {
		ChalkLogger.log();
	}
};

void startCli();
