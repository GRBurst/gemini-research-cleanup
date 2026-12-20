# Every check of the flake, one derivation each. The names are the ones
# AGENTS.md, README.md and .github/workflows/check.yml list: build them one at a
# time and capped (AGENTS.md, "Commands"), never `nix flake check` without a
# memory cap.
{
  self,
  pkgs,
  lib,
  home-manager,
}: let
  leakLib = import ./leak {inherit lib pkgs;};
in {
  # node --test over test/*.test.mjs (plain node, no dependencies).
  unit = pkgs.runCommand "unit" {nativeBuildInputs = [pkgs.nodejs_22];} ''
    cp -r ${self} src
    chmod -R u+w src
    cd src
    export HOME=$TMPDIR
    node --test test/*.test.mjs
    touch $out
  '';

  leak = leakLib.check self;
  leak-selftest = leakLib.selftest;

  format = pkgs.runCommand "format" {nativeBuildInputs = [pkgs.alejandra];} ''
    alejandra --check ${self} 2>&1
    touch $out
  '';

  # The Home Manager module, evaluated at flake evaluation (checks/hm.nix).
  hm = import ./hm.nix {inherit lib pkgs self home-manager;};
}
