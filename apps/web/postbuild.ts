import { execSync } from "child_process";
import { createHash } from "crypto";
import fs from "fs";

const bundle = fs.readFileSync("./crates/gramax-wasm/dist/gramax-wasm.js", "utf-8");

// js/opfs-write-errors.js replaces this emscripten function with an edited copy of its body.
const UPSTREAM_WRITE_ACCESS_SHA256 = "3d018c8ebc0679e0b097bc5ee4c36d558276ef30d5e2161054a78680fd8a6614";

const upstreamWriteAccess = (): string => {
	const emscripten = execSync("em-config EMSCRIPTEN_ROOT", { encoding: "utf-8" }).trim();
	const library = fs.readFileSync(`${emscripten}/src/lib/libwasmfs_opfs.js`, "utf-8");
	return /^ {2}_wasmfs_opfs_write_access__[\s\S]*?^ {2}\},$/m.exec(library)?.[0] ?? "";
};

if (createHash("sha256").update(upstreamWriteAccess()).digest("hex") !== UPSTREAM_WRITE_ACCESS_SHA256)
	throw "postbuild: emscripten's _wasmfs_opfs_write_access changed — port the change to js/opfs-write-errors.js, then update UPSTREAM_WRITE_ACCESS_SHA256";

if (!bundle.includes("FILE_ERROR_NO_SPACE")) throw "postbuild: js/opfs-write-errors.js is missing from the bundle";

const eventListener = `worker.addEventListener("message",(ev)=>{ev.data.type=="otel"&&self.send_otel(ev.data.spans);ev.data.type=="remote-progress"&&onRemoteProgress(ev.data.progress);ev.data.ptr&&self.on_done(ev.data.callbackId,ev.data.ptr);});`;

const minifiedTarget = `allocateUnusedWorker(){var worker;worker=new Worker(new URL("gramax-wasm.js",import.meta.url),{type:"module",name:"em-pthread"});PThread.unusedWorkers.push(worker);return worker}`;

const minifiedReplacement = `allocateUnusedWorker(){var worker;worker=new Worker(new URL("gramax-wasm.js",import.meta.url),{type:"module",name:"em-pthread"});${eventListener}PThread.unusedWorkers.push(worker);return worker}`;

const replaced = bundle.replace(minifiedTarget, minifiedReplacement);

if (replaced === bundle) throw "postbuild: replacement failed — Emscripten bundle format may have changed";

fs.writeFileSync("./crates/gramax-wasm/dist/gramax-wasm.js", replaced);

// The page counts decompressed bytes, so it needs the module's real size to say how much is left.
const wasmBytes = fs.statSync("./crates/gramax-wasm/dist/gramax-wasm.wasm").size;
fs.writeFileSync("./crates/gramax-wasm/dist/gramax-wasm.meta.json", `${JSON.stringify({ bytes: wasmBytes })}\n`);
