import type Path from "@core/FileProvider/Path/Path";

const YAML_DATA_EXTENSIONS = new Set(["yaml", "yml", "json"]);

/** A file read as YAML, which JSON is too: OpenAPI specs and their references, database diagrams. */
const isYamlDataPath = (path: Path): boolean => YAML_DATA_EXTENSIONS.has(path.extension?.toLowerCase());

export default isYamlDataPath;
