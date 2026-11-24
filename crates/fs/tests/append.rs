use std::fs;
use std::path::Path;

use gramaxfs::backend::DiskFs;
use gramaxfs::backend::Fs;
use gramaxfs::error::IoError;
use tempfile::TempDir;

#[test]
fn appends_after_what_the_file_holds() {
	let dir = TempDir::new().unwrap();
	let disk = DiskFs::new(dir.path().to_path_buf());

	disk.write(Path::new("clip.mp4"), b"first ", None).unwrap();
	disk.append(Path::new("clip.mp4"), b"second ").unwrap();
	disk.append(Path::new("clip.mp4"), b"third").unwrap();

	assert_eq!(fs::read(dir.path().join("clip.mp4")).unwrap(), b"first second third");
}

#[test]
fn refuses_a_file_that_is_not_there() {
	let dir = TempDir::new().unwrap();
	let disk = DiskFs::new(dir.path().to_path_buf());

	assert!(disk.append(Path::new("clip.mp4"), b"bytes").is_err());
	assert!(!dir.path().join("clip.mp4").exists());
}

#[test]
fn refuses_a_path_outside_the_root() {
	let dir = TempDir::new().unwrap();
	let disk = DiskFs::new(dir.path().join("root"));
	fs::create_dir(dir.path().join("root")).unwrap();
	fs::write(dir.path().join("outside.mp4"), b"kept").unwrap();

	let err = disk.append(Path::new("../outside.mp4"), b"bytes").unwrap_err();

	assert!(matches!(err, IoError::WouldEscape { .. }));
	assert_eq!(fs::read(dir.path().join("outside.mp4")).unwrap(), b"kept");
}
