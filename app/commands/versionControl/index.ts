import lfs from "@app/commands/versionControl/lfs";
import statuses from "@app/commands/versionControl/statuses";
import init from "../storage/init";
import addAll from "./addAll";
import abortCheckoutState from "./branch/abortCheckoutState";
import checkout from "./branch/checkout";
import create from "./branch/create";
import deleteBranch from "./branch/delete";
import get from "./branch/get";
import getBranchToCheckout from "./branch/getBranchToCheckout";
import mergeInto from "./branch/mergeInto";
import reset from "./branch/reset";
import diff from "./diff";
import discard from "./discard";
import fileStatus from "./fileStatus";
import getCommitAuthors from "./getCommitAuthors";
import getCommitRange from "./getCommitRange";
import abort from "./mergeConflict/abort";
import getArticleConflictState from "./mergeConflict/getArticleConflictState";
import getFileConflict from "./mergeConflict/getFileConflict";
import getMergeData from "./mergeConflict/getMergeData";
import getMergedArticle from "./mergeConflict/getMergedArticle";
import resolve from "./mergeConflict/resolve";
import resolveArticleDispute from "./mergeConflict/resolveArticleDispute";
import resolveFileConflict from "./mergeConflict/resolveFileConflict";
import validateMerge from "./mergeConflict/validateMerge";
import restore from "./restore";
import revision from "./revision";
import undoDiscard from "./undoDiscard";

const versionControl = {
	init,
	discard,
	undoDiscard,
	restore,
	fileStatus,
	statuses,
	getCommitAuthors,
	getCommitRange,
	addAll,
	revision,
	lfs,
	mergeConflict: {
		getMergeData,
		getFileConflict,
		getMergedArticle,
		getArticleConflictState,
		abort,
		resolve,
		resolveFileConflict,
		resolveArticleDispute,
		validateMerge,
	},
	branch: {
		getBranchToCheckout,
		abortCheckoutState,
		mergeInto,
		checkout,
		create,
		deleteBranch,
		reset,
		get,
	},
	diff,
};

export default versionControl;
