import chat from "./chat";
import chatAvailable from "./chatAvailable";
import getIndexingProgress from "./getIndexingProgress";
import metrics from "./metrics";
import resetSearchData from "./resetSearchData";
import searchCommand from "./searchCommand";

const search = {
	resetSearchData,
	searchCommand,
	chat,
	chatAvailable,
	getIndexingProgress,
	metrics,
};

export default search;
