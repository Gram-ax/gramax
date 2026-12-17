//! A file's signature: size, change time and inode (file id on Windows). The kernel sets the change time on every
//! write and every change of metadata, and nothing short of root sets it back, so a file whose signature has not
//! changed has not been rewritten — unlike the modification time, which `touch`, `cp -p` and `rsync -t` put back.
//! Emscripten counts as unix, but WasmFS sets the change time once, when a tab first opens the file: the web build
//! signs nothing and trusts its queue of writes instead.

use std::fs::Metadata;
use std::path::Path;
use std::time::Duration;
use std::time::SystemTime;
use std::time::UNIX_EPOCH;

/// The kernel takes the change time from a coarse clock: two writes of the same size within one tick of it leave the
/// same signature, so a file changed this recently is read rather than trusted.
#[cfg_attr(not(any(all(unix, not(target_os = "emscripten")), windows)), allow(dead_code))]
const SETTLED_AFTER: Duration = Duration::from_secs(2);

#[cfg_attr(not(any(all(unix, not(target_os = "emscripten")), windows)), allow(dead_code))]
fn settled(changed: Duration) -> bool {
	SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().saturating_sub(changed) >= settled_after()
}

#[cfg(not(feature = "test-support"))]
fn settled_after() -> Duration {
	SETTLED_AFTER
}

#[cfg(feature = "test-support")]
static SETTLED_AFTER_MS: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(SETTLED_AFTER.as_millis() as u64);

#[cfg(feature = "test-support")]
fn settled_after() -> Duration {
	Duration::from_millis(SETTLED_AFTER_MS.load(std::sync::atomic::Ordering::Relaxed))
}

/// A test of the scan cannot wait two seconds after each write; the clock tick it guards against is under 10 ms.
#[cfg(feature = "test-support")]
pub fn settle_signatures_after(window: Duration) {
	SETTLED_AFTER_MS.store(window.as_millis() as u64, std::sync::atomic::Ordering::Relaxed);
}

/// Only articles and their comments are ever checked by signature; on a network share each check of the volume is a
/// round trip.
#[cfg_attr(not(any(all(unix, not(target_os = "emscripten")), windows)), allow(dead_code))]
fn is_signed(path: &Path) -> bool {
	path.extension().is_some_and(|ext| ext == "md" || ext == "markdown")
		|| path
			.file_name()
			.and_then(|name| name.to_str())
			.is_some_and(|name| name.ends_with(".comments.yaml"))
}

#[cfg(all(unix, not(target_os = "emscripten")))]
pub(crate) fn of(meta: &Metadata, path: &Path) -> Option<String> {
	use std::os::unix::fs::MetadataExt;

	if !is_signed(path) {
		return None;
	}
	let changed = Duration::new(meta.ctime().max(0) as u64, meta.ctime_nsec().max(0) as u32);
	if !settled(changed) || !file_system_keeps_change_time(path)? {
		return None;
	}
	Some(format!("{}:{}.{:09}:{}", meta.len(), meta.ctime(), meta.ctime_nsec(), meta.ino()))
}

/// NTFS and ReFS keep a change time (`ChangeTime`) and a file id of their own, but `Metadata` gives neither: the
/// file is opened for its attributes.
#[cfg(windows)]
pub(crate) fn of(meta: &Metadata, path: &Path) -> Option<String> {
	use std::os::windows::fs::OpenOptionsExt;
	use std::os::windows::io::AsRawHandle;

	use windows_sys::Win32::Storage::FileSystem::FileBasicInfo;
	use windows_sys::Win32::Storage::FileSystem::GetFileInformationByHandle;
	use windows_sys::Win32::Storage::FileSystem::GetFileInformationByHandleEx;
	use windows_sys::Win32::Storage::FileSystem::GetFinalPathNameByHandleW;
	use windows_sys::Win32::Storage::FileSystem::GetVolumeInformationByHandleW;
	use windows_sys::Win32::Storage::FileSystem::BY_HANDLE_FILE_INFORMATION;
	use windows_sys::Win32::Storage::FileSystem::FILE_BASIC_INFO;
	use windows_sys::Win32::Storage::FileSystem::FILE_FLAG_BACKUP_SEMANTICS;
	use windows_sys::Win32::Storage::FileSystem::FILE_NAME_OPENED;
	use windows_sys::Win32::Storage::FileSystem::FILE_READ_ATTRIBUTES;
	use windows_sys::Win32::Storage::FileSystem::VOLUME_NAME_GUID;

	if !is_signed(path) {
		return None;
	}
	let file = std::fs::OpenOptions::new()
		.access_mode(FILE_READ_ATTRIBUTES)
		.custom_flags(FILE_FLAG_BACKUP_SEMANTICS)
		.open(path)
		.ok()?;
	let handle = file.as_raw_handle();
	// SAFETY: `handle` stays open while `file` lives; each struct is written by its call before it is read.
	unsafe {
		// Network shares have no volume GUID path, including shares mapped to a drive letter.
		let mut resolved = [0u16; 260];
		if GetFinalPathNameByHandleW(handle, resolved.as_mut_ptr(), resolved.len() as u32, FILE_NAME_OPENED | VOLUME_NAME_GUID) == 0 {
			return None;
		}
		let mut system = [0u16; 16];
		let named = GetVolumeInformationByHandleW(
			handle,
			std::ptr::null_mut(),
			0,
			std::ptr::null_mut(),
			std::ptr::null_mut(),
			std::ptr::null_mut(),
			system.as_mut_ptr(),
			system.len() as u32,
		);
		let system = String::from_utf16_lossy(&system[..system.iter().position(|&c| c == 0).unwrap_or(0)]);
		if named == 0 || !(system == "NTFS" || system == "ReFS") {
			return None;
		}
		let mut basic: FILE_BASIC_INFO = std::mem::zeroed();
		let size = std::mem::size_of::<FILE_BASIC_INFO>() as u32;
		if GetFileInformationByHandleEx(handle, FileBasicInfo, &mut basic as *mut _ as *mut _, size) == 0 {
			return None;
		}
		// 100 ns ticks since 1601.
		const UNIX_EPOCH_TICKS: i64 = 116_444_736_000_000_000;
		let since_epoch = (basic.ChangeTime - UNIX_EPOCH_TICKS).max(0) as u64;
		if !settled(Duration::from_nanos(since_epoch.saturating_mul(100))) {
			return None;
		}
		let mut id: BY_HANDLE_FILE_INFORMATION = std::mem::zeroed();
		if GetFileInformationByHandle(handle, &mut id) == 0 {
			return None;
		}
		Some(format!(
			"{}:{}:{:x}.{:x}.{:x}",
			meta.len(),
			basic.ChangeTime,
			id.dwVolumeSerialNumber,
			id.nFileIndexHigh,
			id.nFileIndexLow
		))
	}
}

#[cfg(any(target_os = "emscripten", not(any(unix, windows))))]
pub(crate) fn of(_meta: &Metadata, _path: &Path) -> Option<String> {
	None
}

/// FAT and exFAT keep no change time of their own: the driver answers with the modification time, so a rewrite
/// that puts the old time back goes unseen. Network file systems answer whatever their server keeps. Asked for each
/// file: a device id is reused by whatever is mounted next.
#[cfg(all(unix, not(target_os = "emscripten")))]
fn statfs(path: &Path) -> Option<libc::statfs> {
	use std::os::unix::ffi::OsStrExt;

	let path = std::ffi::CString::new(path.as_os_str().as_bytes()).ok()?;
	let mut stat = std::mem::MaybeUninit::<libc::statfs>::uninit();
	// SAFETY: `path` is a valid C string and `stat` is written by the call before it is read.
	if unsafe { libc::statfs(path.as_ptr(), stat.as_mut_ptr()) } != 0 {
		return None;
	}
	Some(unsafe { stat.assume_init() })
}

#[cfg(target_vendor = "apple")]
fn file_system_keeps_change_time(path: &Path) -> Option<bool> {
	const WITHOUT_CHANGE_TIME: &[&str] = &["msdos", "exfat", "smbfs", "nfs", "webdav", "afpfs", "macfuse", "osxfuse"];

	let stat = statfs(path)?;
	let name = unsafe { std::ffi::CStr::from_ptr(stat.f_fstypename.as_ptr()) }.to_str().ok()?;
	Some(!WITHOUT_CHANGE_TIME.contains(&name))
}

#[cfg(all(unix, not(target_vendor = "apple"), not(target_os = "emscripten")))]
fn file_system_keeps_change_time(path: &Path) -> Option<bool> {
	// Magic numbers from linux/magic.h: MSDOS (vfat too), exFAT, SMB, SMB2, CIFS, NFS, FUSE.
	const WITHOUT_CHANGE_TIME: &[u64] = &[0x4d44, 0x2011_bab0, 0x517b, 0xfe53_4d42, 0xff53_4d42, 0x6969, 0x6573_5546];

	let stat = statfs(path)?;
	Some(!WITHOUT_CHANGE_TIME.contains(&((stat.f_type as u64) & 0xffff_ffff)))
}

#[cfg(test)]
mod tests {
	use std::io::Write;

	use super::*;

	fn signature_of(path: &Path) -> Option<String> {
		of(&std::fs::metadata(path).unwrap(), path)
	}

	fn settle() {
		std::thread::sleep(SETTLED_AFTER + Duration::from_millis(100));
	}

	#[cfg(unix)]
	#[test]
	fn a_file_changed_within_the_clock_tick_has_none() {
		let dir = tempfile::tempdir().unwrap();
		let path = dir.path().join("a.md");
		std::fs::write(&path, "aaaa").unwrap();

		assert_eq!(signature_of(&path), None);
	}

	#[cfg(unix)]
	#[test]
	fn a_file_other_than_an_article_has_none() {
		let dir = tempfile::tempdir().unwrap();
		let path = dir.path().join("a.png");
		std::fs::write(&path, "aaaa").unwrap();
		settle();

		assert_eq!(signature_of(&path), None);
	}

	#[cfg(unix)]
	#[test]
	fn the_comments_of_an_article_have_one() {
		let dir = tempfile::tempdir().unwrap();
		let path = dir.path().join("a.comments.yaml");
		std::fs::write(&path, "aaaa").unwrap();
		settle();

		assert!(signature_of(&path).is_some());
	}

	#[cfg(unix)]
	#[test]
	fn an_untouched_file_keeps_it() {
		let dir = tempfile::tempdir().unwrap();
		let path = dir.path().join("a.md");
		std::fs::write(&path, "aaaa").unwrap();
		settle();
		std::fs::read(&path).unwrap();

		assert!(signature_of(&path).is_some());
		assert_eq!(signature_of(&path), signature_of(&path));
	}

	#[cfg(unix)]
	#[test]
	fn a_rewrite_with_the_old_modification_time_put_back_changes_it() {
		let dir = tempfile::tempdir().unwrap();
		let path = dir.path().join("a.md");
		std::fs::write(&path, "aaaa").unwrap();
		settle();
		let before = signature_of(&path).expect("a local disk keeps the change time");
		let modified = std::fs::metadata(&path).unwrap().modified().unwrap();

		std::fs::OpenOptions::new().write(true).open(&path).unwrap().write_all(b"bbbb").unwrap();
		std::fs::File::options().write(true).open(&path).unwrap().set_modified(modified).unwrap();
		settle();

		assert_eq!(std::fs::metadata(&path).unwrap().modified().unwrap(), modified);
		let after = signature_of(&path).expect("a local disk keeps the change time");
		assert_ne!(after, before);
	}

	#[cfg(unix)]
	#[test]
	fn a_file_replaced_by_another_of_the_same_size_changes_it() {
		let dir = tempfile::tempdir().unwrap();
		let path = dir.path().join("a.md");
		let other = dir.path().join("b.md");
		std::fs::write(&path, "aaaa").unwrap();
		std::fs::write(&other, "bbbb").unwrap();
		settle();
		let before = signature_of(&path).expect("a local disk keeps the change time");

		std::fs::rename(&other, &path).unwrap();
		settle();

		assert_ne!(signature_of(&path).expect("a local disk keeps the change time"), before);
	}
}
