#!/bin/sh
# Takes two pictures of the real Pata window on a Mac, showing docs/sample and none of your own files.
#   sh tools/pictures.sh <install-pata.sh> <folder for the pictures>
# It builds a copy of Pata under another name in a temporary folder, with records of its own, so the Pata you use, its
# settings and its files stay out of it. The app you run this from needs macOS's Screen Recording permission; without
# it the script says so and leaves nothing behind.
set -eu
[ $# = 2 ] || { echo "Say which installer and where to put the pictures: sh tools/pictures.sh install-pata.sh pictures" >&2; exit 2; }
[ "$(uname -s)" = Darwin ] || { echo "This only works on a Mac." >&2; exit 2; }
here=$(cd "$(dirname "$0")/.." && pwd)
installer=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
mkdir -p "$2"; out=$(cd "$2" && pwd)
T=$(mktemp -d "${TMPDIR:-/tmp}/pata-pictures.XXXXXX"); T=$(cd "$T" && pwd -P)
app="$T/Pata Pictures.app"
reg=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister
quit() { pkill -U "$(id -u)" -f "^$app/Contents/MacOS/Pata" >/dev/null 2>&1 || true; }
trap 'quit; defaults delete local.pata.pictures >/dev/null 2>&1 || true; "$reg" -u "$app" >/dev/null 2>&1 || true; rm -rf "$T"' EXIT

echo "Building a copy for the pictures…"
sh "$installer" source "$T/source" >/dev/null
cd "$T/source"
grep -q PATA_RECORDS mac/main.m || { echo "This installer's Pata can't keep apart from your own files, so no pictures were taken." >&2; exit 1; }
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
xcrun clang -fobjc-arc -Os -mmacosx-version-min=14.0 -framework Cocoa -framework WebKit -framework UniformTypeIdentifiers -framework CoreServices mac/main.m mac/Files.m -o "$app/Contents/MacOS/Pata"
cp mac/Info.plist "$app/Contents/Info.plist"
plutil -replace CFBundleIdentifier -string local.pata.pictures "$app/Contents/Info.plist"
plutil -remove CFBundleDocumentTypes "$app/Contents/Info.plist" # so that no .md file ever opens in this copy
cp mac/Pata.icns "$app/Contents/Resources/"; cp -R dist/web "$app/Contents/Resources/web"
codesign --force --sign - "$app" 2>/dev/null
cat > "$T/window.m" <<'M'
#import <Foundation/Foundation.h>
#import <CoreGraphics/CoreGraphics.h>
int main(int n, char **a) { // prints the number of the biggest ordinary window of one process
  NSArray *all = CFBridgingRelease(CGWindowListCopyWindowInfo(kCGWindowListOptionOnScreenOnly, kCGNullWindowID));
  double best = 0; int found = 0;
  for (NSDictionary *w in all) {
    if ([w[@"kCGWindowOwnerPID"] intValue] != atoi(a[1]) || [w[@"kCGWindowLayer"] intValue] != 0) continue;
    double size = [w[@"kCGWindowBounds"][@"Width"] doubleValue] * [w[@"kCGWindowBounds"][@"Height"] doubleValue];
    if (size > best) { best = size; found = [w[@"kCGWindowNumber"] intValue]; }
  }
  printf("%d\n", found);
  return found ? 0 : 1;
}
M
xcrun clang -fobjc-arc -framework Foundation -framework CoreGraphics "$T/window.m" -o "$T/window"

folder="$T/tea-stall"
picture() { # name, colours, light or dark, file on show, other tab, whether to edit the file while it is open
  rm -rf "$folder" "$T/records"; cp -R "$here/docs/sample" "$folder"; mkdir -p "$T/records/files"
  printf '{"edition":2,"look":"%s","palette":"%s","roots":["%s"],"tabs":["%s","%s"],"at":1,"rail":true,"side":true}' "$3" "$2" "$folder" "$folder/$5" "$folder/$4" > "$T/records/prefs.json"
  open -n --env "PATA_RECORDS=$T/records" "$app"
  sleep 4
  [ "$6" = edit ] || sleep 9
  if [ "$6" = edit ]; then
    sed -e 's/Friday, 3 April/Friday, 10 April/' -e 's/- \[ \] Paint the sign/- [x] Paint the sign/' "$folder/$4" > "$T/new"; cat "$T/new" > "$folder/$4"
    sleep 9
  fi
  # Its own records exist only if it really kept apart from yours.
  [ -f "$T/records/index.json" ] || { echo "The copy did not use its own records, so no picture was taken." >&2; exit 1; }
  pid=$(pgrep -U "$(id -u)" -f "^$app/Contents/MacOS/Pata" | head -1)
  number=$("$T/window" "$pid") || { echo "The window was not found, so no picture was taken." >&2; exit 1; }
  screencapture -x -o "-l$number" "$T/$1" || true
  [ -s "$T/$1" ] || { echo "macOS gave no picture. The app you ran this from may lack Screen Recording permission." >&2; exit 1; }
  sips -Z 1600 "$T/$1" >/dev/null
  quit; sleep 2
}
picture 1-changes.png glass light plan.md README.md edit
picture 2-by-night.png ink dark notes/website.md menu.md look
picture 4-bengali.png glass light menu.md plan.md look
cp "$T/1-changes.png" "$T/2-by-night.png" "$T/4-bengali.png" "$out/"
echo "Three pictures are in $out. Look at them before they go anywhere."
