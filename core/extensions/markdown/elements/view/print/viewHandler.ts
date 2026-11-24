import ImagePaginator from "@ext/markdown/elements/image/print/ImagePaginator";
import { throwIfAborted } from "@ext/print/utils/pagination/abort";
import type { PrintNodeHandler } from "@ext/print/utils/pagination/nodeHandlers";
import Paginator from "@ext/print/utils/pagination/Paginator";
import ContainerListPaginator from "../../list/print/ContainerListPaginator";

const viewHandlerFn: PrintNodeHandler["handle"] = async (node, paginator) => {
	if (node.dataset?.component !== "view") return false;
	// A Gantt has no list to deal out across pages: like a diagram, it is scaled or cut to the page.
	if (!node.querySelector("ul, ol")) {
		await new ImagePaginator(node as HTMLDivElement, paginator).paginateNode();
		return true;
	}

	const containerListPaginator = new ContainerListPaginator(node as HTMLDivElement, paginator);
	await containerListPaginator.paginateNode();
	await Paginator.controlInfo.yieldTick();
	throwIfAborted(Paginator.controlInfo.signal);
	return true;
};

const viewHandler: PrintNodeHandler = {
	handle: viewHandlerFn,
};

export default viewHandler;
