import type { Command } from "commander";
import { addOptionsToCommand, type OptionProps } from "../build/command";

export interface FormatOptions {
	destination: string;
	check: boolean;
}

const formatOptions: {
	[K in keyof FormatOptions]: OptionProps;
} = {
	destination: {
		description: "Path to the catalog directory",
		defaultValue: {
			value: process.cwd(),
			description: "current directory",
		},
		short: "d",
		type: "path",
	},
	check: {
		description: "Do not write anything; list the files that do not follow the standard",
		short: "c",
	},
};

export const generateFormatCommand = (program: Command) => {
	const formatCommand = program
		.command("format")
		.description("Rewrite the articles of the specified catalog in the standard format")
		.helpOption("-h, --help", "Display help for the format command")
		.action(async (options) => {
			const { formatCommandFunction } = await import(".");
			await formatCommandFunction(options);
		});

	addOptionsToCommand(formatCommand, formatOptions);
};
