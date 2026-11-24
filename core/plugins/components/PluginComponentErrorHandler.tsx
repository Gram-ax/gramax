import ErrorHandler from "@ext/errorHandlers/client/components/ErrorHandler";
import { span } from "@ext/loggers/opentelemetry";

class PluginComponentErrorHandler extends ErrorHandler {
	// A third-party plugin's error, recorded the way the rest of the plugin runtime does, not sent to Bugsnag.
	override componentDidCatch(error: Error): void {
		span()?.recordException(error);
	}

	override renderError(): null {
		return null;
	}
}

export default PluginComponentErrorHandler;
