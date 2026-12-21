<p align="center"><img src=".github/media/RepoBanner.png" alt="Solace Client" width="720"></p>

# Solace Client

A Minecraft client and launcher written in Rust, by **Solace Mission**.

> Copyright © 2026 Solace Mission. Based on OneLauncher / OneClient © Polyfrost and contributors, licensed under GPL-3.0.

## Download

Builds come from GitHub Actions. Open the **Actions** tab, pick the latest green
**SolaceClient Nightly (Unsigned)** run and download your platform from **Artifacts**:

| Platform | File |
| --- | --- |
| Windows | `*-setup.exe` installer, or the standalone `solace_app-windows-*.exe` |
| macOS | `.dmg` (Apple Silicon `aarch64`, Intel `x86_64`) |
| Linux | `.deb`, `.rpm` or `.AppImage` |

Nightly builds are unsigned, so Windows and macOS will warn on first launch.

## Build from source

```
cargo run -p solace_app
cargo build -p solace_app --release
```

Installers use [cargo-packager](https://github.com/crabnebula-dev/cargo-packager);
the config is in `packages/solace_app/Cargo.toml` under `[package.metadata.packager]`.

## Server

`server/` is the small Node.js server that hosts the Terms, Privacy Policy, version list, bundle catalog and status page the launcher reads. See [server/README.md](./server/README.md).

## License

**GPL-3.0-only.** See [LICENSE](./LICENSE) and [ATTRIBUTION.md](./ATTRIBUTION.md).
Original code copyright Polyfrost and contributors.
