{
  description = "gdr-clean: clean Markdown exported from Gemini Deep Research";

  inputs.nixpkgs.url = "github:nixos/nixpkgs/nixos-unstable";

  outputs = {
    self,
    nixpkgs,
  }: let
    inherit (nixpkgs) lib;
    systems = ["x86_64-linux" "aarch64-linux" "x86_64-darwin" "aarch64-darwin"];
    forAll = f: lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
    manifest = builtins.fromJSON (builtins.readFile ./package.json);
  in {
    # nodejs_22 and a wrapper; imagemagick comes last on PATH, so a `magick`
    # of the user's system wins.
    packages = forAll (pkgs: {
      default = pkgs.stdenvNoCC.mkDerivation {
        pname = "gdr-clean";
        inherit (manifest) version;
        src = ./.;
        nativeBuildInputs = [pkgs.makeWrapper];
        dontBuild = true;
        installPhase = ''
          runHook preInstall
          mkdir -p $out/lib/gdr-clean $out/bin
          cp -r bin src package.json $out/lib/gdr-clean/
          makeWrapper ${lib.getExe pkgs.nodejs_22} $out/bin/gdr-clean \
            --add-flags $out/lib/gdr-clean/bin/gdr-clean.mjs \
            --suffix PATH : ${lib.makeBinPath [pkgs.imagemagick]}
          runHook postInstall
        '';
        meta.mainProgram = "gdr-clean";
      };
    });

    apps = forAll (pkgs: {
      default = {
        type = "app";
        program = lib.getExe self.packages.${pkgs.stdenv.hostPlatform.system}.default;
      };
    });

    formatter = forAll (pkgs: pkgs.alejandra);

    checks = forAll (pkgs: let
      leak = import ./checks/leak {inherit lib pkgs;};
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
    });
  };
}
