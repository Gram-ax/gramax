//! A full disk or browser storage keeps its own name across the bridge, so the app can say so.

use std::io;
use std::io::ErrorKind;

use gramaxfs::error::IoError;

#[test]
fn storage_full_error_kind_gets_its_own_variant() {
	let err = IoError::from(io::Error::from(ErrorKind::StorageFull));
	assert_eq!(serde_json::to_value(&err).unwrap()["name"], "StorageFull");
}
