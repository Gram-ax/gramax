import type { ItemFilter } from "@core/FileStructue/Catalog/Catalog";
import isCatalogListed from "@core/FileStructue/Catalog/isCatalogListed";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import type { Item } from "@core/FileStructue/Item/Item";
import RouterPathProvider from "@core/RouterPath/RouterPathProvider";
import type { Workspace } from "@ext/workspace/Workspace";

const EARLIEST_REAL_MTIME_MS = Date.UTC(2000, 0, 1);

class SEOGenerator {
	constructor(
		private _workspace: Workspace,
		private _filters: ItemFilter[] = [],
	) {}

	async generateSitemapIndex(baseUrl: string) {
		const listed = Array.from(this._workspace.getAllCatalogs().values()).filter(isCatalogListed);
		const catalogs = await Promise.all(listed.map((entry) => this._workspace.getContextlessCatalog(entry.name)));
		let sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n
			<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`;

		catalogs.forEach((catalog) => {
			if (!this._filters.every((f) => f(catalog.getRootCategory(), catalog))) return;
			sitemap += `  <sitemap>\n`;
			sitemap += `    <loc>${baseUrl}/${catalog.name}</loc>\n`;
			sitemap += `  </sitemap>\n`;
		});

		sitemap += `</sitemapindex>`;
		return sitemap;
	}

	generateRobots(sitemapUrl: string, disableSeo: boolean): string {
		return `User-agent: *\n${
			disableSeo
				? "Disallow: /*\n"
				: `Disallow: /admin/\nDisallow: /api/*\nAllow: /api/sitemap/*\n\nSitemap: ${sitemapUrl}\n`
		}`;
	}

	generateStaticRobots(sitemapUrl: string) {
		return `User-agent: *
Disallow:
Sitemap: ${sitemapUrl}\n`;
	}

	async generateCatalogSitemap(domain: string, catalog: ReadonlyCatalog): Promise<string> {
		let sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`;

		const items = isCatalogListed(catalog) ? catalog.getItems() : [];
		sitemap += await this._processItems(catalog, items, domain);

		sitemap += `</urlset>`;
		return sitemap;
	}

	// `getItems` lists nested items too, so categories are not descended into.
	private async _processItems(catalog: ReadonlyCatalog, items: Item[], domain: string) {
		let sitemap = "";
		for (const item of items) {
			if (!this._filters.every((f) => f(item, catalog))) continue;
			const pathname = await catalog.getPathname(item);
			const logicPath = RouterPathProvider.getLogicPath(pathname);
			const lastmod = await this._getLastmod(item);
			sitemap += `  <url>\n`;
			sitemap += `    <loc>${domain}/${logicPath}</loc>\n`;
			if (lastmod) sitemap += `    <lastmod>${lastmod}</lastmod>\n`;
			sitemap += `  </url>\n`;
		}

		return sitemap;
	}

	// Items built from the scanned tree carry lastModified = 0, so the date comes from the file, which a pull may have just removed.
	// A catalog read from git objects (a portal's bare clone) has no file times and reports 0, which is not a date.
	private async _getLastmod(item: Item): Promise<string | null> {
		const stat = await this._workspace
			.getFileProvider()
			.getStat(item.ref.path)
			.catch(() => null);
		if (!stat?.isFile() || stat.mtimeMs < EARLIEST_REAL_MTIME_MS) return null;
		return new Date(stat.mtimeMs).toISOString().slice(0, 10);
	}
}
export default SEOGenerator;
