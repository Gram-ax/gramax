#![allow(clippy::missing_safety_doc)]
#![cfg(target_family = "wasm")]

mod boot;
mod ffi;
mod fs;
mod git;
mod git_http_error;
mod opentelemetry;
mod threading;
mod utils;

use ffi::*;

#[repr(C)]
struct Buffer {
	len: usize,
	ptr: *const u8,
	err: bool,
}

impl Buffer {
	pub fn null() -> Self {
		Self {
			len: 0,
			ptr: std::ptr::null(),
			err: false,
		}
	}

	pub unsafe fn boxed(self) -> *const std::ffi::c_void {
		Box::into_raw(Box::new(self)).cast()
	}

	fn into_error(self) -> Self {
		Self { err: true, ..self }
	}
}

impl<E: serde::Serialize> From<Result<Vec<u8>, E>> for Buffer {
	fn from(value: Result<Vec<u8>, E>) -> Self {
		match value {
			Ok(value) => Self::from(value),
			Err(err) => Self::from(serde_json::to_vec(&err).expect("unable to serialize err")).into_error(),
		}
	}
}

impl From<Vec<u8>> for Buffer {
	fn from(value: Vec<u8>) -> Self {
		if value.is_empty() {
			return Self::null();
		}
		Self {
			len: value.len(),
			ptr: value.leak().as_ptr(),
			err: false,
		}
	}
}

pub(crate) const MOUNTPOINT: &str = "/mnt";

unsafe fn main() -> i32 {
	boot::report("started");

	std::panic::set_hook(Box::new(|info| {
		let location = info
			.location()
			.map(|l| format!("{}:{}:{}", l.file(), l.line(), l.column()))
			.unwrap_or_else(|| "<unknown>".into());
		let payload = info.payload();
		let msg = if let Some(s) = payload.downcast_ref::<&str>() {
			(*s).to_string()
		} else if let Some(s) = payload.downcast_ref::<String>() {
			s.clone()
		} else {
			"<non-string panic payload>".to_string()
		};
		eprintln!("rust panic at {location}: {msg}");
	}));

	let mountpoint = std::ffi::CString::new(MOUNTPOINT).unwrap().into_raw();
	let backend = wasmfs_create_opfs_backend();

	assert!(!backend.is_null());
	let create_status = wasmfs_create_directory(mountpoint, 0o777, backend);

	if let Err(err) = opentelemetry::init() {
		println!("failed to initialize logging: {}", err);
		return 1;
	}

	assert_eq!(create_status, 0, "failed to create directory {MOUNTPOINT}");
	boot::report("mounted");
	0
}
