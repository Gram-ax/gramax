module.exports = () => {
	// Workers start after the global setup and inherit it: suites of one run share the id.
	process.env.GRAMAX_TEST_RUN_ID = `${Date.now()}-${process.pid}`;
	if (!process.env.DEBUG_JEST)
		console.log("Disabled console logging, because of not debug run, to enable set DEBUG_JEST env");
};
