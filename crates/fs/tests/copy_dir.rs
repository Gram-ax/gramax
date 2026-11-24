#![cfg(unix)]

use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::Path;

use gramaxfs::backend::DiskFs;
use gramaxfs::backend::Fs;
use tempfile::TempDir;

fn set_mode(path: &Path, mode: u32) {
	fs::set_permissions(path, fs::Permissions::from_mode(mode)).unwrap();
}

#[test]
fn a_folder_copy_that_can_not_read_a_folder_inside_fails() {
	let dir = TempDir::new().unwrap();
	let disk = DiskFs::new(dir.path().to_path_buf());
	fs::create_dir_all(dir.path().join("category/videos")).unwrap();
	fs::write(dir.path().join("category/videos/clip.mp4"), b"video").unwrap();
	set_mode(&dir.path().join("category/videos"), 0o000);
	if fs::read_dir(dir.path().join("category/videos")).is_ok() {
		return set_mode(&dir.path().join("category/videos"), 0o755);
	}

	let copied = disk.copy(Path::new("category"), Path::new("copy"));
	set_mode(&dir.path().join("category/videos"), 0o755);

	assert!(copied.is_err(), "a folder that could not be read was left out of the copy");
}

#[test]
fn a_folder_is_copied_with_everything_inside() {
	let dir = TempDir::new().unwrap();
	let disk = DiskFs::new(dir.path().to_path_buf());
	fs::create_dir_all(dir.path().join("category/videos")).unwrap();
	fs::write(dir.path().join("category/_index.md"), b"index").unwrap();
	fs::write(dir.path().join("category/videos/clip.mp4"), b"video").unwrap();

	disk.copy(Path::new("category"), Path::new("copy")).unwrap();

	assert_eq!(fs::read(dir.path().join("copy/_index.md")).unwrap(), b"index");
	assert_eq!(fs::read(dir.path().join("copy/videos/clip.mp4")).unwrap(), b"video");
	assert_eq!(fs::read(dir.path().join("category/videos/clip.mp4")).unwrap(), b"video");
}

#[test]
fn a_folder_is_not_copied_into_itself() {
	let dir = TempDir::new().unwrap();
	let disk = DiskFs::new(dir.path().to_path_buf());
	fs::create_dir_all(dir.path().join("category")).unwrap();
	fs::write(dir.path().join("category/_index.md"), b"index").unwrap();

	assert!(disk.copy(Path::new("category"), Path::new("category/inner")).is_err());
	assert!(!dir.path().join("category/inner").exists());
}
