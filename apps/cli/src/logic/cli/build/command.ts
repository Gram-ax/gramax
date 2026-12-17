import camelToKebabCase from "@core-ui/camelToKebabCase";
import { type Command, Option } from "commander";
import { join } from "path";
import ChalkLogger from "../../../utils/ChalkLogger";

export interface BuildOptions {
	source: string;
	destination: string;
	SkipCheck: boolean;
	forceUiLangSync: boolean;
	features: string;
	customCss: string;
	docxTemplates: string;
	pdfTemplates: string;
	baseUrl: string;
	copySiteUrl: string;
	siteFiles: string;
	Versions: boolean;
}

export interface OptionProps {
	description: string;
	defaultValue?: { value: unknown; description?: string };
	short?: string;
	type?: string;
}

const buildOptions: { [K in keyof BuildOptions]: OptionProps } = {
	source: {
		description: "Path to the source directory created using the Gramax editor",
		defaultValue: {
			value: process.cwd(),
			description: "current directory",
		},
		short: "s",
		type: "path",
	},
	destination: {
		description: "Path where the generated static site will be saved",
		defaultValue: {
			value: join(process.cwd(), "/build"),
			description: "./build",
		},
		short: "d",
		type: "path",
	},
	SkipCheck: {
		description: "Skip the check process",
		defaultValue: {
			value: false,
			description: "false",
		},
	},
	forceUiLangSync: {
		description: "Use UI language same as content language if available",
		defaultValue: {
			value: false,
			description: "false",
		},
		short: "l",
	},
	features: {
		description: "Enable specific features for the build (comma-separated list)",
		defaultValue: {
			value: "",
			description: "none",
		},
		short: "f",
		type: "string",
	},
	customCss: {
		description: "Path to CSS file to include in the build",
		defaultValue: {
			value: "",
			description: "none",
		},
		short: "cc",
		type: "path",
	},
	docxTemplates: {
		description: "Path or glob pattern to DOCX templates for document export",
		defaultValue: {
			value: "",
			description: "none",
		},
		short: "dt",
		type: "path|glob",
	},
	pdfTemplates: {
		description:
			"Path or glob pattern to PDF templates for document export (requires the 'export-pdf' feature to be enabled)",
		defaultValue: {
			value: "",
			description: "none",
		},
		short: "pt",
		type: "path|glob",
	},
	baseUrl: {
		description: "Base site URL for sitemap.xml and robots.txt.",
		type: "url",
	},
	copySiteUrl: {
		description: "URL where a reader of the site takes a copy of it (set by GES Cloud)",
		type: "url",
	},
	siteFiles: {
		description:
			"Path of a JSON file to write the catalog files the site takes to, by their paths in the catalog (set by GES Cloud)",
		type: "path",
	},
	Versions: {
		description:
			"Also build a site for every branch and tag matching the catalog's `versions` property (Linux with glibc only)",
		defaultValue: {
			value: false,
			description: "false",
		},
	},
};

export const generateBuildCommand = (program: Command) => {
	const buildCommand = program
		.command("build")
		.description("Build a static site from the specified source directory")
		.helpOption("-h, --help", "Display help for the build command")
		.addHelpText(
			"afterAll",
			`
	Example:
	  cli build -s ./my-site -d ./build`,
		)
		.action(async (options) => {
			const startTime = Date.now();
			const { default: buildCommandFunction } = await import(".");
			await buildCommandFunction(options);
			const endTime = Date.now();
			const duration = ((endTime - startTime) / 1000).toFixed(2);
			ChalkLogger.log();
			ChalkLogger.log(`Build completed successfully in ${duration}s`, { prefix: "SUCCESS" });
		});

	addOptionsToCommand(buildCommand, buildOptions);
};

export const addOptionsToCommand = <T>(command: Command, options: { [K in keyof T]: OptionProps }): void => {
	for (const key in options) {
		const { description, defaultValue, short, type } = options[key as keyof T];
		const flag = `${short ? `-${short}, ` : ""}--${camelToKebabCase(key)} ${type ? `<${type}>` : ""}`;
		const option = new Option(flag, description);
		defaultValue && option.default(defaultValue.value, defaultValue.description);
		command.addOption(option);
	}
};
