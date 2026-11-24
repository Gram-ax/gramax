import { deepEqual } from "@core/utils/deepEqual";
import { useRef } from "react";

const useDeepStable = <T>(value: T): T => {
	const ref = useRef(value);
	if (!deepEqual(ref.current, value)) ref.current = value;
	return ref.current;
};

export default useDeepStable;
