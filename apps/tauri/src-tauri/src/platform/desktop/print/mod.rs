use std::path::PathBuf;

use serde::Serialize;
use tauri::*;
use tauri_otel_context::OtelContext;

#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "macos")]
pub use macos::*;

#[cfg(target_os = "windows")]
mod windows;
#[cfg(target_os = "windows")]
pub use windows::*;

#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum PdfDestination {
	Chosen { path: PathBuf },
	Cancelled,
	NotWritable { path: PathBuf, reason: String },
}

#[command(async)]
pub fn choose_pdf_destination(_otel: OtelContext, file_name: String) -> PdfDestination {
	let Some(path) = rfd::FileDialog::new().set_file_name(file_name).add_filter("PDF", &["pdf"]).save_file() else {
		return PdfDestination::Cancelled;
	};

	match super::check_can_write(&path) {
		Ok(()) => PdfDestination::Chosen { path },
		Err(error) => PdfDestination::NotWritable {
			path,
			reason: error.to_string(),
		},
	}
}
