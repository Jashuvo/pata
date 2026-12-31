#!/bin/sh
# Checks the Mac side on Linux: Files.m is built and run on GNUstep; main.m is type-checked against GNUstep's headers
# and hand-written outlines of the newer Apple ones in mac/tests/stubs. Neither replaces a build on a Mac.
set -e
cd "$(dirname "$0")/.."
OBJC="$(ls -d /usr/lib/gcc/x86_64-linux-gnu/*/include | tail -1)"
INC="-isystem /usr/include/GNUstep -isystem $OBJC -DGNUSTEP -DGNUSTEP_BASE_LIBRARY=1 -DGNU_GUI_LIBRARY=1 -D_GNU_SOURCE"
out="$(mktemp -d)"
clang -w -fobjc-runtime=gnustep-1.6 -fexceptions -fobjc-exceptions -fconstant-string-class=NSConstantString -DGNU_RUNTIME=1 $INC \
  mac/Files.m mac/tests/files_test.m mac/tests/stubs/shim.c -o "$out/files_test" -L"$(dirname "$OBJC")" -Wl,--wrap=__objc_exec_class -lgnustep-base -lobjc -lpthread
"$out/files_test" 2>/dev/null
[ "$1" = files ] || clang -fsyntax-only -fobjc-arc -fobjc-runtime=macosx-14.0 -fblocks -Wall -Wextra -Wno-unused-parameter -ferror-limit=200 -Imac/tests/stubs $INC mac/main.m mac/preview/Preview.m mac/Files.m mac/tests/files_test.m
