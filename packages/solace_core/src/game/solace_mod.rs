//! The Solace in-game features (HUD, zoom, keystrokes, menu) ship inside the
//! launcher. Before a supported game starts they are copied into its mods
//! folder, so players never download or manage a mod themselves.
//!
//! The two jars in `assets/` are filled in by CI from the `solace` repository
//! and Modrinth. A local build without them has empty placeholders, and in that
//! case nothing is installed.

use std::io;
use std::path::Path;

use solace_common::domain::GameLoader;

const MOD_JAR: &[u8] = include_bytes!("../../assets/solace-client.jar");
const FABRIC_API_JAR: &[u8] = include_bytes!("../../assets/fabric-api.jar");

const MOD_FILE: &str = "solace-client.jar";
const FABRIC_API_FILE: &str = "fabric-api-solace.jar";
const SUPPORTED_MC_VERSION: &str = "1.21.4";

/// A real jar is a zip; the CI-less placeholders are empty.
fn is_real(jar: &[u8]) -> bool {
    jar.len() > 1024 && jar.starts_with(b"PK")
}

#[must_use]
pub fn applies_to(loader: GameLoader, mc_version: &str) -> bool {
    loader == GameLoader::Fabric
        && mc_version == SUPPORTED_MC_VERSION
        && is_real(MOD_JAR)
        && is_real(FABRIC_API_JAR)
}

fn write_if_changed(path: &Path, bytes: &[u8]) -> io::Result<()> {
    if std::fs::read(path).is_ok_and(|existing| existing == bytes) {
        return Ok(());
    }
    std::fs::write(path, bytes)
}

fn has_fabric_api(mods_dir: &Path) -> bool {
    std::fs::read_dir(mods_dir).is_ok_and(|entries| {
        entries.flatten().any(|entry| {
            let name = entry.file_name().to_string_lossy().to_lowercase();
            name.starts_with("fabric-api") && name != FABRIC_API_FILE
        })
    })
}

/// Copies the Solace mod (and Fabric API, if the instance has none) into `mods_dir`.
pub fn install(mods_dir: &Path) -> io::Result<()> {
    std::fs::create_dir_all(mods_dir)?;
    write_if_changed(&mods_dir.join(MOD_FILE), MOD_JAR)?;
    if has_fabric_api(mods_dir) {
        let _ = std::fs::remove_file(mods_dir.join(FABRIC_API_FILE));
    } else {
        write_if_changed(&mods_dir.join(FABRIC_API_FILE), FABRIC_API_JAR)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn placeholders_are_not_installed() {
        assert!(!is_real(b""));
        assert!(!is_real(b"PK"));
        assert!(is_real(&[b'P', b'K'].iter().copied().chain(std::iter::repeat_n(0, 2000)).collect::<Vec<_>>()));
    }

    #[test]
    fn other_versions_and_loaders_are_left_alone() {
        assert!(!applies_to(GameLoader::Forge, "1.21.4"));
        assert!(!applies_to(GameLoader::Fabric, "1.8.9"));
    }
}
