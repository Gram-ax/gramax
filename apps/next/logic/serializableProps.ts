// Next rejects non-JSON values (undefined, Error instances in catalogProps) in getServerSideProps props only in dev.
// The browser gets the JSON copy in production anyway, so dev takes that copy too; production skips the extra round trip.
export const toSerializableProps = <T>(props: T): T =>
	process.env.NODE_ENV === "production" ? props : JSON.parse(JSON.stringify(props));
