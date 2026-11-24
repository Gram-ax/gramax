import { $ } from "bun";
import path from "path";
import { createDmg } from "../dmg";
import * as sign from "../sign";
import { Builder } from "./builder";

abstract class DarwinBuilder extends Builder {
	override get isSigningSupported(): boolean {
		return true;
	}

	private get dmgFilename(): string {
		const ext = this.platform === "darwin-aarch64" ? "aarch64" : "x64";
		return `${this.opts.productName}_${this.opts.version}_${ext}.dmg`;
	}

	override async _build(): Promise<void> {
		const target = this.target;
		const config = this._createTauriConfig();
		const profile = this.profile;

		// tauri bundles the app and its updater archive; the dmg is made by createDmg
		await $`cargo tauri build --ci --bundles app --target ${target} -c ${config} -- --profile ${profile}`
			.cwd("apps/tauri")
			.throws(true);

		const app = path.join(this.targetDir, "bundle/macos", `${this.opts.productName}.app`);
		await createDmg(app, this.opts.productName, path.join(this.targetDir, "bundle/dmg", this.dmgFilename));
	}

	override async _package(): Promise<void> {
		const bundlesrc = path.join(this.targetDir, "bundle/macos");
		const dmgsrc = path.join(this.targetDir, "bundle/dmg");

		await this._artifact({
			name: `gramax.${this.platform}.app.tar.gz`,
			srcdir: bundlesrc,
			filename: `${this.opts.productName}.app`,
			tar: true,
		});

		await this._artifact({
			name: `gramax.${this.platform}.dmg`,
			srcdir: dmgsrc,
			filename: this.dmgFilename,
		});

		await this._artifact({
			name: `gramax.${this.platform}.update.tar.gz`,
			srcdir: bundlesrc,
			filename: `${this.opts.productName}.app.tar.gz`,
		});

		await this._artifact({
			name: `gramax.${this.platform}.update.tar.gz.sig`,
			srcdir: bundlesrc,
			filename: `${this.opts.productName}.app.tar.gz.sig`,
		});
	}

	override async _sign(): Promise<void> {
		await sign.macos(path.join(this.outdir, `gramax.${this.platform}.dmg`));
	}

	override async _verify(): Promise<void> {
		await sign.macos.verify(path.join(this.outdir, `gramax.${this.platform}.dmg`));
	}
}

export class DarwinArm64Builder extends DarwinBuilder {
	override get platform(): string {
		return "darwin-aarch64";
	}

	override get humanPlatform(): string {
		return "mac-silicon";
	}

	override get target(): string {
		return "aarch64-apple-darwin";
	}
}

export class DarwinX64Builder extends DarwinBuilder {
	override get platform(): string {
		return "darwin-x86_64";
	}

	override get humanPlatform(): string {
		return "mac-intel";
	}

	override get target(): string {
		return "x86_64-apple-darwin";
	}
}
