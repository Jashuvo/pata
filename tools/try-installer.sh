#!/bin/sh
# Walks through the installer on Linux with stand-ins for the Mac's own commands: install, install again, a preview
# that will not build, source, remove. It checks the steps and the bundle, not the compiler's work.
set -e
cd "$(dirname "$0")/.."
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
mkdir -p "$T/bin" "$T/home/Desktop" "$T/home/.Trash"
put() { printf '#!/bin/sh\n%s\n' "$2" > "$T/bin/$1"; chmod +x "$T/bin/$1"; }
put uname 'echo Darwin'; put sw_vers 'echo 15.6'; put xcode-select 'echo /Library/Developer/CommandLineTools'
put xcrun '[ "$1" = --find ] && exit 0
case "$NOPREVIEW$*" in 1*Preview.m*) echo "no such framework"; exit 1;; esac
out=; while [ $# -gt 0 ]; do [ "$1" = -o ] && out=$2; case "$1" in *.m) [ -f "$1" ] || { echo "no $1"; exit 1; };; esac; shift; done
printf "#!/bin/sh\necho all passed\n" > "$out"; chmod +x "$out"'
put codesign 'for last; do :; done; [ -d "$last" ] || exit 1; echo "sign $(basename "$last")" >> "$HOME/log"'
put defaults 'echo local.pata.reader'; put open 'echo "open $(basename "$1")" >> "$HOME/log"'; put pkill 'exit 1'
put pluginkit 'echo "pluginkit $1 $(basename "$2")" >> "$HOME/log"'; put qlmanage 'exit 0'
export HOME="$T/home" PATH="$T/bin:$PATH" TMPDIR="$T/"
me="$PWD/dist/install-pata.sh"; app="$HOME/Applications/Pata.app"
sh "$me"; for f in MacOS/Pata Info.plist Resources/Pata.icns Resources/web/index.html Resources/LICENSE Resources/NOTICE Resources/licenses/libraries.txt PlugIns/PataPreview.appex/Contents/MacOS/PataPreview PlugIns/PataPreview.appex/Contents/Resources/preview.js; do [ -f "$app/Contents/$f" ] || { echo "missing $f"; exit 1; }; done
sh "$me"
NOPREVIEW=1 sh "$me"; [ ! -e "$app/Contents/PlugIns" ] && [ -f "$app/Contents/MacOS/Pata" ] || { echo "half a preview was left"; exit 1; }
sh "$me" source "$HOME/src"; [ -f "$HOME/src/mac/preview/Preview.m" ]
sh "$me" remove; [ ! -e "$app" ]
cat "$HOME/log"; echo "installer steps work"
