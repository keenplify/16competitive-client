//! Tells a genuine Valve file from any other one, so a Steam update of the game can
//! be told apart from a file the player or another program put there.
#![cfg(windows)]

use std::{mem::{size_of, zeroed}, os::windows::ffi::OsStrExt, path::Path, ptr::null_mut};
use windows_sys::Win32::Security::{
    Cryptography::{CertGetNameStringW, CERT_NAME_ATTR_TYPE},
    WinTrust::*,
};

/// Organization names on the certificates Valve has signed the game with.
const VALVE: [&str; 3] = ["Valve", "Valve Corp.", "Valve Corporation"];

/// The signature is valid, chains to a root Windows trusts, and belongs to Valve.
pub(crate) fn signed_by_valve(path: &Path) -> bool {
    signer_organization(path).is_some_and(|name| VALVE.contains(&name.as_str()))
}

fn signer_organization(path: &Path) -> Option<String> {
    let wide: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
    unsafe {
        let mut file: WINTRUST_FILE_INFO = zeroed();
        file.cbStruct = size_of::<WINTRUST_FILE_INFO>() as u32;
        file.pcwszFilePath = wide.as_ptr();
        let mut data: WINTRUST_DATA = zeroed();
        data.cbStruct = size_of::<WINTRUST_DATA>() as u32;
        data.dwUIChoice = WTD_UI_NONE;
        data.fdwRevocationChecks = WTD_REVOKE_NONE;
        data.dwUnionChoice = WTD_CHOICE_FILE;
        data.Anonymous.pFile = &mut file;
        data.dwStateAction = WTD_STATEACTION_VERIFY;
        data.dwProvFlags = WTD_CACHE_ONLY_URL_RETRIEVAL;
        let mut action = WINTRUST_ACTION_GENERIC_VERIFY_V2;
        let valid = WinVerifyTrust(null_mut(), &mut action, (&mut data as *mut WINTRUST_DATA).cast()) == 0;
        let name = if valid { organization(&data) } else { None };
        data.dwStateAction = WTD_STATEACTION_CLOSE;
        WinVerifyTrust(null_mut(), &mut action, (&mut data as *mut WINTRUST_DATA).cast());
        name
    }
}

unsafe fn organization(data: &WINTRUST_DATA) -> Option<String> {
    let provider = WTHelperProvDataFromStateData(data.hWVTStateData);
    if provider.is_null() { return None; }
    let signer = WTHelperGetProvSignerFromChain(provider, 0, 0, 0);
    if signer.is_null() || (*signer).csCertChain == 0 { return None; }
    let certificate = (*(*signer).pasCertChain).pCert;
    if certificate.is_null() { return None; }
    let attribute = b"2.5.4.10\0"; // organizationName
    let mut buffer = [0u16; 256];
    let length = CertGetNameStringW(certificate, CERT_NAME_ATTR_TYPE, 0, attribute.as_ptr().cast(),
        buffer.as_mut_ptr(), buffer.len() as u32);
    (length > 1).then(|| String::from_utf16_lossy(&buffer[..length as usize - 1]))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unsigned_and_foreign_files_are_not_valve() {
        assert!(!signed_by_valve(&std::env::current_exe().unwrap()));
        assert!(!signed_by_valve(Path::new("C:/missing/client.dll")));
        // Signed by Microsoft, so a valid signature alone is not enough.
        let powershell = std::path::PathBuf::from(std::env::var_os("SystemRoot").unwrap())
            .join("System32/WindowsPowerShell/v1.0/powershell.exe");
        assert!(!signed_by_valve(&powershell));
    }

    #[test]
    fn valve_files_are_recognised_and_a_changed_byte_is_not() {
        let Some(path) = std::env::var_os("C16_TEST_VALVE_DLL") else { return; };
        assert!(signed_by_valve(Path::new(&path)));
        let copy = std::env::temp_dir().join(format!("16c-valve-{}.dll", uuid::Uuid::new_v4()));
        let mut bytes = std::fs::read(path).unwrap();
        bytes[4096] ^= 1;
        std::fs::write(&copy, bytes).unwrap();
        assert!(!signed_by_valve(&copy));
        std::fs::remove_file(copy).unwrap();
    }
}
