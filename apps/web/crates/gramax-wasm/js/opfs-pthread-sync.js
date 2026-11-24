// emscripten 5.0.4+ marks these async under ASYNCIFY even with -pthread, where they run on the OPFS
// worker and finish through emscripten_proxy_finish; unwinding inside the proxying queue corrupts
// memory. Remove once the pinned emsdk includes emscripten-core/emscripten#27633.
addToLibrary({
	_wasmfs_opfs_init_root_directory__async: false,
	_wasmfs_opfs_get_child__async: false,
	_wasmfs_opfs_get_entries__async: false,
	_wasmfs_opfs_insert_file__async: false,
	_wasmfs_opfs_insert_directory__async: false,
	_wasmfs_opfs_move_file__async: false,
	_wasmfs_opfs_remove_child__async: false,
	_wasmfs_opfs_open_access__async: false,
	_wasmfs_opfs_open_blob__async: false,
	_wasmfs_opfs_close_access__async: false,
	_wasmfs_opfs_read_access__async: false,
	_wasmfs_opfs_read_blob__async: false,
	_wasmfs_opfs_write_access__async: false,
	_wasmfs_opfs_get_size_access__async: false,
	_wasmfs_opfs_get_size_file__async: false,
	_wasmfs_opfs_set_size_access__async: false,
	_wasmfs_opfs_set_size_file__async: false,
	_wasmfs_opfs_flush_access__async: false,
});
