{
  lib,
  stdenvNoCC,
  makeWrapper,
  nodejs_22,
  imagemagick,
}:
stdenvNoCC.mkDerivation {
  pname = "gdr-clean";
  version = (lib.importJSON ../package.json).version;
  src = ./..;
  nativeBuildInputs = [makeWrapper];
  dontBuild = true;
  installPhase = ''
    runHook preInstall
    mkdir -p $out/lib/gdr-clean $out/bin
    cp -r bin src package.json $out/lib/gdr-clean/
    makeWrapper ${lib.getExe nodejs_22} $out/bin/gdr-clean \
      --add-flags $out/lib/gdr-clean/bin/gdr-clean.mjs \
      --suffix PATH : ${lib.makeBinPath [imagemagick]}
    runHook postInstall
  '';
  meta.mainProgram = "gdr-clean";
}
