import type NodeConverter from "@ext/confluence/core/cloud/model/NodeConverter";
import startInDomain from "@ext/markdown/elements/list/edit/models/orderList/logic/startInDomain";

const orderedList: NodeConverter = (orderedListNode) => {
	return {
		type: "orderedList",
		attrs: { start: startInDomain(orderedListNode.attrs?.order), tight: false },
		content: orderedListNode.content,
	};
};

export default orderedList;
