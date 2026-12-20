{
  description = "gdr-clean: clean Markdown exported from Gemini Deep Research";

  inputs.nixpkgs.url = "github:nixos/nixpkgs/nixos-unstable";

  # Checks only: the `hm` check evaluates the Home Manager module. A consumer
  # makes these follow its own inputs.
  inputs.home-manager.url = "github:nix-community/home-manager";
  inputs.home-manager.inputs.nixpkgs.follows = "nixpkgs";

  outputs = {
    self,
    nixpkgs,
    home-manager,
  }: let
    inherit (nixpkgs) lib;
    systems = ["x86_64-linux" "aarch64-linux" "x86_64-darwin" "aarch64-darwin"];
    forAll = f: lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
  in {
    packages = forAll (pkgs: {
      # nodejs_22 and a wrapper; imagemagick comes last on PATH, so a `magick`
      # of the user's system wins. One definition in packages/, called from
      # the flake and from the Home Manager module's default.
      default = pkgs.callPackage ./packages/gdr-clean.nix {};
    });

    # Home Manager module: installs the tool and writes the global configuration
    # (spec §Configuration).
    homeModules.default = {
      key = "gdr-clean#homeModules.default";
      imports = [./modules];
    };

    apps = forAll (pkgs: {
      default = {
        type = "app";
        program = lib.getExe self.packages.${pkgs.stdenv.hostPlatform.system}.default;
      };
    });

    formatter = forAll (pkgs: pkgs.alejandra);

    # Every check, one derivation each (checks/default.nix); the names are the
    # ones AGENTS.md, README.md and the workflow list.
    checks = forAll (pkgs: import ./checks {inherit lib pkgs self home-manager;});
  };
}
