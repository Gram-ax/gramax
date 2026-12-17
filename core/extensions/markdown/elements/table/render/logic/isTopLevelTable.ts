const isTopLevelTable = (table: HTMLTableElement) => {
	const wrapper = table.closest('[data-wrapper="table"]');
	let parent = wrapper?.parentElement?.parentElement?.parentElement;

	while (parent?.matches('[data-component="fragment"]')) {
		parent = parent.parentElement;
		if (parent?.classList.contains("block-comment-view")) parent = parent.parentElement;
		if (parent?.hasAttribute("data-node-view-wrapper")) parent = parent.parentElement;
		if (parent?.classList.contains("node-fragment")) parent = parent.parentElement;
	}

	return parent?.nodeName === "ARTICLE" || Boolean(parent?.classList.contains("ProseMirror"));
};

export default isTopLevelTable;
