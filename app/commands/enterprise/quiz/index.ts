import addAnswer from "@app/commands/enterprise/quiz/answer/add";
import answers from "@app/commands/enterprise/quiz/answers";
import attempts from "@app/commands/enterprise/quiz/attempts";
import getTestResult from "@app/commands/enterprise/quiz/getTestResult";
import addTest from "@app/commands/enterprise/quiz/test/add";
import existTest from "@app/commands/enterprise/quiz/test/exist";
import users from "@app/commands/enterprise/quiz/users";

export default {
	test: {
		add: addTest,
		exist: existTest,
	},
	answer: {
		add: addAnswer,
	},
	answers,
	attempts,
	getTestResult,
	users,
};
