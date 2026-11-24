import { FragmentPaginator } from "@ext/markdown/elements/fragment/print/FragmentPaginator";
import { throwIfAborted } from "@ext/print/utils/pagination/abort";
import type { PrintNodeHandler } from "@ext/print/utils/pagination/nodeHandlers";
import Paginator from "@ext/print/utils/pagination/Paginator";

/** On paper a scenario is a flat run of blocks, which the container paginator of fragments splits like any text. */
const scenarioHandlerFn: PrintNodeHandler["handle"] = async (node, paginator) => {
	if (node.dataset?.component !== "scenario") return false;

	await new FragmentPaginator(node as HTMLDivElement, paginator).paginateNode();
	await Paginator.controlInfo.yieldTick();
	throwIfAborted(Paginator.controlInfo.signal);
	return true;
};

const scenarioHandler: PrintNodeHandler = {
	handle: scenarioHandlerFn,
};

export default scenarioHandler;
