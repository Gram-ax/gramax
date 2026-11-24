import type { Event } from "@bugsnag/js";
import type BootError from "./BootError";
import formatBootReport from "./formatBootReport";

/**
 * What a boot failure carries into Bugsnag. `boot.reference` is the code the person sees on the error page
 * and copies with the details, so their event is found by it; the grouping stays by reason, not by person.
 */
const annotateBootEvent = (event: Pick<Event, "groupingHash" | "addMetadata">, error: BootError) => {
	event.groupingHash = `boot: ${error.reason}`;
	event.addMetadata("boot", { details: formatBootReport(error.report), ...error.report });
};

export default annotateBootEvent;
