import addComment from "./comments/add";
import deleteComment from "./comments/delete";
import editComment from "./comments/edit";
import listComments from "./comments/list";
import setProcessed from "./comments/processed";
import getRating from "./ratings/get";
import setRating from "./ratings/set";

export default {
	comments: {
		list: listComments,
		add: addComment,
		edit: editComment,
		delete: deleteComment,
		processed: setProcessed,
	},
	ratings: {
		get: getRating,
		set: setRating,
	},
};
