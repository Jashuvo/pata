#!/bin/sh
# Builds Pata on this Mac from its source and puts it in Applications.
#   sh install-pata.sh                 build and install, then open
#   sh install-pata.sh source <folder> only unpack the source into a new folder
#   sh install-pata.sh remove          move the app and what it remembers to the Trash
# Needs macOS 14 or later and Apple's Command Line Tools. It downloads nothing and asks for no password.
set -eu

say() { printf '%s\n' "$*"; }
stop() { printf '\n%s\n' "$*" >&2; exit 1; }
# Closes a running Pata. It writes what it remembers within half a second of any change, so nothing is lost.
close() { pkill -U "$(id -u)" -f "^$1/Contents/MacOS/Pata" >/dev/null 2>&1 && sleep 1 || true; }
ours() { [ "$(defaults read "$1/Contents/Info" CFBundleIdentifier 2>/dev/null)" = "$id" ]; }
unpack() { sed '1,/^__PATA__$/d' "$0" | base64 --decode | tar -xzf - -C "$1"; }

[ "$(uname -s)" = Darwin ] || stop "Pata is a Mac app, so this only works on a Mac."
name=Pata.app
id=local.pata.reader
if [ -w /Applications ]; then apps=/Applications; else apps="$HOME/Applications"; fi

case "${1:-install}" in
  source)
    [ -n "${2:-}" ] || stop "Say where to put it: sh $0 source ~/pata-reader"
    [ ! -e "$2" ] || stop "$2 is already there, so nothing was unpacked."
    mkdir -p "$2"; unpack "$2"; say "The source is in $2"; exit 0 ;;
  remove)
    when=$(date +%H%M%S)
    for it in "/Applications/$name" "$HOME/Applications/$name"; do
      if [ -d "$it" ] && ours "$it"; then close "$it"; mv "$it" "$HOME/.Trash/Pata $when.app"; fi
    done
    [ ! -d "$HOME/Library/Application Support/Pata" ] || mv "$HOME/Library/Application Support/Pata" "$HOME/.Trash/Pata records $when"
    say "Pata is in the Trash."; exit 0 ;;
  install) ;;
  *) stop "Pata does not know \"$1\". Run it with nothing after it to install." ;;
esac

major=$(sw_vers -productVersion | cut -d. -f1)
[ "$major" -ge 14 ] || stop "Pata needs macOS 14 or later. This Mac has $(sw_vers -productVersion)."
xcode-select -p >/dev/null 2>&1 && xcrun --find clang >/dev/null 2>&1 || stop "Pata is built on your Mac with Apple's Command Line Tools, which are not here yet.
Run this once, let it finish, then run the installer again:

  xcode-select --install"

work=$(mktemp -d "${TMPDIR:-/tmp}/pata-build.XXXXXX")
trap 'rm -rf "$work"' EXIT
say "Unpacking…"
unpack "$work"
cd "$work"

build() { xcrun clang -fobjc-arc -Os -mmacosx-version-min=14.0 "$@" >>"$work/log" 2>&1; }
say "Checking the file code on this Mac…"
build -framework Foundation mac/Files.m mac/tests/files_test.m -o files_test && ./files_test >>"$work/log" 2>&1 || {
  cp "$work/log" "$HOME/Desktop/pata-build.log" 2>/dev/null || true; tail -30 "$work/log" >&2
  stop "The check failed, so nothing was installed. The details are in pata-build.log on your Desktop."; }

say "Building the app…"
app="$work/$name/Contents"
mkdir -p "$app/MacOS" "$app/Resources"
build -framework Cocoa -framework WebKit -framework UniformTypeIdentifiers -framework CoreServices mac/main.m mac/Files.m -o "$app/MacOS/Pata" || {
  cp "$work/log" "$HOME/Desktop/pata-build.log" 2>/dev/null || true; tail -30 "$work/log" >&2
  stop "The build failed, so nothing was installed. The details are in pata-build.log on your Desktop."; }
cp mac/Info.plist "$app/Info.plist"
cp mac/Pata.icns "$app/Resources/Pata.icns"
cp -R dist/web "$app/Resources/web"
cp -R LICENSE NOTICE licenses "$app/Resources/"

# The preview for Finder's space bar. If it cannot be built here, the app still goes in without it.
side="$app/PlugIns/PataPreview.appex"
mkdir -p "$side/Contents/MacOS" "$side/Contents/Resources"
cp mac/preview/Info.plist "$side/Contents/Info.plist"
cp dist/preview/*.js "$side/Contents/Resources/"
if build -fapplication-extension -Wl,-e,_NSExtensionMain -framework Cocoa -framework Quartz -framework JavaScriptCore -framework UniformTypeIdentifiers mac/preview/Preview.m mac/Files.m -o "$side/Contents/MacOS/PataPreview" \
  && codesign --force --sign - --entitlements mac/preview/sandbox.plist "$side" >>"$work/log" 2>&1; then preview=yes
else
  preview=no; rm -rf "$app/PlugIns"; cp "$work/log" "$HOME/Desktop/pata-build.log" 2>/dev/null || true
fi

codesign --force --sign - "$work/$name" >>"$work/log" 2>&1 || stop "The app could not be signed for this Mac, so nothing was installed."

mkdir -p "$apps"
there="$apps/$name"
if [ -e "$there" ]; then
  ours "$there" || stop "Another app called Pata is already in $apps, so nothing was installed."
  close "$there"
  mv "$there" "$work/old.app"
fi
mv "$work/$name" "$there"
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$there" >/dev/null 2>&1 || true
if [ "$preview" = yes ]; then
  pluginkit -a "$there/Contents/PlugIns/PataPreview.appex" >/dev/null 2>&1 || true
  qlmanage -r >/dev/null 2>&1 || true
  say "Press the space bar on a .md file in Finder to preview it."
else say "The Finder preview could not be built, so it was left out. The details are in pata-build.log on your Desktop."; fi
say "Pata is in $apps ($(du -sh "$there" | cut -f1 | tr -d ' '))."
open "$there"
exit 0
