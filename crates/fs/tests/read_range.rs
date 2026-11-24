use std::fs;
use std::path::Path;

use gramaxfs::backend::DiskFs;
use gramaxfs::backend::Fs;
use gramaxfs::error::IoError;
use tempfile::TempDir;

fn disk_with_file(bytes: &[u8]) -> (TempDir, DiskFs) {
	let dir = TempDir::new().unwrap();
	fs::write(dir.path().join("clip.mp4"), bytes).unwrap();
	let disk = DiskFs::new(dir.path().to_path_buf());
	(dir, disk)
}

#[test]
fn reads_the_bytes_at_the_offset() {
	let bytes: Vec<u8> = (0..=255).collect();
	let (_dir, disk) = disk_with_file(&bytes);

	assert_eq!(disk.read_range(Path::new("clip.mp4"), 100, 20).unwrap(), bytes[100..120]);
}

#[test]
fn stops_at_the_end_of_the_file() {
	let bytes: Vec<u8> = (0..=255).collect();
	let (_dir, disk) = disk_with_file(&bytes);

	assert_eq!(disk.read_range(Path::new("clip.mp4"), 250, 100).unwrap(), bytes[250..]);
	assert!(disk.read_range(Path::new("clip.mp4"), 1000, 10).unwrap().is_empty());
}

#[test]
fn refuses_a_path_outside_the_root() {
	let dir = TempDir::new().unwrap();
	let disk = DiskFs::new(dir.path().join("root"));
	fs::create_dir(dir.path().join("root")).unwrap();
	fs::write(dir.path().join("outside.mp4"), b"video").unwrap();

	let err = disk.read_range(Path::new("../outside.mp4"), 0, 10).unwrap_err();

	assert!(matches!(err, IoError::WouldEscape { .. }));
}
