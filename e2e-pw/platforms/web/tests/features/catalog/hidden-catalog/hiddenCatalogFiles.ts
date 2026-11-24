/** A regular catalog and one hidden in its doc-root; the same words sit in an article of each. */
export const hiddenCatalogFiles = {
	"open-docs": {
		"doc-root.yml": "title: Open Docs\n",
		"guide.md": "---\ntitle: Open guide\n---\n\nzanzibar walnut on the shelf.",
	},
	"closed-kit": {
		"doc-root.yml": "title: Closed Kit\nhidden: true\n",
		"recipe.md": "---\ntitle: Closed recipe\n---\n\nzanzibar walnut in the drawer.",
	},
};
