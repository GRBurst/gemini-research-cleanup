{
  config,
  lib,
  pkgs,
  ...
}: let
  cfg = config.programs.gdr-clean;
in {
  options.programs.gdr-clean = {
    enable = lib.mkEnableOption "the gdr-clean Markdown cleaner";

    package = lib.mkOption {
      type = lib.types.package;
      default = pkgs.callPackage ../packages/gdr-clean.nix {};
      defaultText = lib.literalExpression "pkgs.callPackage ../packages/gdr-clean.nix { }";
      description = "The gdr-clean package to install.";
    };

    settings = lib.mkOption {
      type = lib.types.attrs;
      default = {};
      description = ''
        Global configuration for the tool, written to
        ``$XDG_CONFIG_HOME/gdr-clean/gdr-clean.json`` (or ``~/.config/gdr-clean/gdr-clean.json``
        when unset). Schema: ``keep`` (a list of name tokens whose digits are never split),
        ``citeStyle`` (``auto``, ``word`` or ``tag``) and ``noRefs`` (a boolean that stands for
        ``--no-refs``). The command line always wins.
      '';
    };
  };

  config = lib.mkIf cfg.enable {
    home.packages = [cfg.package];

    # The file IS the tool's global config (spec §Configuration); written only when non-empty.
    home.file.".config/gdr-clean/gdr-clean.json" = lib.mkIf (cfg.settings != {}) {
      text = builtins.toJSON cfg.settings;
    };
  };
}
