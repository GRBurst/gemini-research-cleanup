# The Home Manager module is evaluated here, at flake evaluation, so an assertion
# that fails fires there; the derivation only seals it. The mock user is
# leak-safe (the user "u").
{
  lib,
  pkgs,
  self,
  home-manager,
}: let
  hmEval = settings: enable:
    home-manager.lib.homeManagerConfiguration {
      inherit pkgs;
      modules = [
        self.homeModules.default
        ({...}: {
          home.username = "u";
          home.homeDirectory = "/home/u";
          home.stateVersion = "24.11";
          programs.gdr-clean.enable = enable;
          programs.gdr-clean.settings = settings;
        })
      ];
    };
  enabled =
    hmEval {
      keep = ["Llama3"];
      citeStyle = "word";
    }
    true;
  disabled = hmEval {} false;
  empty = hmEval {} true;
  fileKey = ".config/gdr-clean/gdr-clean.json";
  pkg = pkgs.callPackage ../packages/gdr-clean.nix {};
  # Review B1: Nix never forces a derivation's passthru (a failing assertMsg in
  # passthru still builds, exit 0 — verified), so the assertions are bound in the let
  # and forced into the build string: evaluating the check runs them; the build
  # itself is a touch.
  # Review B2: home-manager injects its own defaults into every config (packages and
  # files), so the negative assertions test the ABSENCE of gdr-clean's contribution.
  assertions = [
    (lib.assertMsg (builtins.elem pkg enabled.config.home.packages) "hm: enabled puts the package on home.packages")
    (lib.assertMsg (enabled.config.home.file.${fileKey}.text
      == (builtins.toJSON {
        keep = ["Llama3"];
        citeStyle = "word";
      })) "hm: the settings are written to the global config as JSON")
    (lib.assertMsg (!(builtins.elem pkg disabled.config.home.packages)) "hm: disabled installs nothing")
    (lib.assertMsg (!(builtins.elem fileKey (builtins.attrNames disabled.config.home.file))) "hm: disabled writes no config file")
    (lib.assertMsg (!(builtins.elem fileKey (builtins.attrNames empty.config.home.file))) "hm: empty settings write no config file")
  ];
in
  pkgs.runCommand "hm" {} "${builtins.toJSON assertions}\ntouch $out"
