use std::ffi::CString;

/// Tells the page watching the load how far `main` got. `main` runs on the worker that owns the module,
/// so the message goes straight to the page, not through a pthread.
pub fn report(event: &str) {
	let script = CString::new(format!("self.postMessage({{type:'boot',event:'{event}'}})")).unwrap();
	unsafe { crate::ffi::emscripten_run_script(script.as_ptr().cast()) };
}
