{
  description = "SolaceClient (Polyfrost SolaceClient) pour NixOS";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs = { self, nixpkgs }:
    let
      system = "x86_64-linux";
      pkgs = import nixpkgs {
        inherit system;
        config.allowUnfree = true;
      };

      solace = pkgs.callPackage ./nix/package.nix { };
    in
    {
      packages.${system} = {
        inherit solace;
        default = solace;
      };

      apps.${system}.default = {
        type = "app";
        program = "${solace}/bin/solace";
      };

      overlays.default = final: prev: {
        solace = final.callPackage ./nix/package.nix { };
      };
    };
}
