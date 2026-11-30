{
  description = "gdr-clean: clean Markdown exported from Gemini Deep Research";

  inputs.nixpkgs.url = "github:nixos/nixpkgs/nixos-unstable";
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

    checks = forAll (pkgs: let
      leak = import ./checks/leak {inherit lib pkgs;};
      # The Home Manager module is evaluated at flake evaluation (the assertions fire there);
      # the derivation only seals it. The mock user is leak-safe (the user "u").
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
      pkg = pkgs.callPackage ./packages/gdr-clean.nix {};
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
      leak = leak.check self;
      leak-selftest = leak.selftest;
      format = pkgs.runCommand "format" {nativeBuildInputs = [pkgs.alejandra];} ''
        alejandra --check ${self} 2>&1
        touch $out
      '';
      hm = pkgs.runCommand "hm" {} "${builtins.toJSON assertions}\ntouch $out";
    });
  };
}
