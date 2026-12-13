# Solace Client

Solace Client is a Minecraft client and launcher written in Rust, forked from
[OneLauncher / OneClient](https://github.com/Polyfrost/OneLauncher) by Polyfrost.

Licensed under **GPL-3.0-only**. See `LICENSE` and `ATTRIBUTION.md`. Original code
copyright Polyfrost and contributors.

## Build

```
cargo run -p solace_app
cargo build -p solace_app --release
```

Installers use [cargo-packager](https://github.com/crabnebula-dev/cargo-packager);
config is in `packages/solace_app/Cargo.toml` under `[package.metadata.packager]`.

## Before you release

- Replace `ominusfgas7-bit` in `Cargo.toml`, `packages/solace_app/Cargo.toml`
  and `packages/solace_app/src/constants.rs`.
- Generate your own updater keypair and replace `UPDATER_PUBKEY` in `constants.rs`.
- Remove or replace the `.signpath` config (it belongs to Polyfrost's signing).
