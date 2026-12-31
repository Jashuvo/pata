// Runs Files.m on real files. On Linux: tools/check-mac.sh. On a Mac: the installer runs it before it builds the app.
#import "../Files.h"
#include <sys/stat.h>
#include <unistd.h>
static int bad = 0;
#define CHECK(what, ...) do { if (__VA_ARGS__) printf("ok   %s\n", what); else { bad++; printf("FAIL %s\n", what); } } while (0)
static NSString *dir;
static NSString *Put(NSString *name, const char *bytes, long n) {
  NSString *path = [dir stringByAppendingPathComponent:name];
  [[NSFileManager defaultManager] createDirectoryAtPath:path.stringByDeletingLastPathComponent withIntermediateDirectories:YES attributes:nil error:NULL];
  [[NSData dataWithBytes:bytes length:(NSUInteger)(n < 0 ? (long)strlen(bytes) : n)] writeToFile:path atomically:NO];
  return path;
}
static NSString *Now(NSString *path) { return [[NSString alloc] initWithData:[NSData dataWithContentsOfFile:path] encoding:NSUTF8StringEncoding]; }

int main(void) {
  @autoreleasepool {
    char tmp[] = "/tmp/pata-files-XXXXXX";
    dir = [[NSString alloc] initWithUTF8String:mkdtemp(tmp)];
    NSString *e = nil;

    NSString *a = Put(@"a.md", "# Hi\n\n- [ ] one\n- [x] two\n", -1);
    CHECK("reads text with its size", [PataRead(a, &e)[@"text"] isEqual:@"# Hi\n\n- [ ] one\n- [x] two\n"] && [PataRead(a, &e)[@"size"] intValue] == 26);
    CHECK("reads UTF-16", [PataRead(Put(@"u.md", "\xFF\xFEh\0i\0", 6), &e)[@"text"] hasSuffix:@"hi"]);
    CHECK("reads old Windows text", [PataRead(Put(@"w.md", "caf\xE9", -1), &e)[@"text"] isEqual:@"caf\u00E9"]);
    CHECK("says what is wrong", !PataRead([dir stringByAppendingPathComponent:@"no.md"], &e) && [e isEqual:@"ENOENT"]);
    CHECK("refuses other kinds of file", !PataRead(Put(@"id_rsa", "secret", -1), &e) && [e isEqual:@"ETYPE"] && !PataRead(@"/etc/passwd", &e) && !PataRead(Put(@"x.json", "{}", -1), &e));
    CHECK("refuses bytes that are not text", !PataRead(Put(@"b.md", "a\0b", 3), &e) && [e isEqual:@"ETYPE"]);
    CHECK("refuses a relative path", !PataRead(@"a.md", &e) && !PataStat(@"a.md", &e));
    NSString *pipe = [dir stringByAppendingPathComponent:@"pipe.md"];
    mkfifo(pipe.fileSystemRepresentation, 0600);
    CHECK("does not wait on a pipe", !PataRead(pipe, &e) && [e isEqual:@"ETYPE"]);
    mkdir([dir stringByAppendingPathComponent:@"d.md"].fileSystemRepresentation, 0700);
    CHECK("knows a folder from a file", !PataRead([dir stringByAppendingPathComponent:@"d.md"], &e) && [e isEqual:@"EISDIR"] && [PataStat(dir, &e)[@"folder"] boolValue]);

    CHECK("ticks one box", [PataTick(a, 2, YES, @"- [ ] one", &e)[@"text"] isEqual:@"# Hi\n\n- [x] one\n- [x] two\n"] && [Now(a) isEqual:@"# Hi\n\n- [x] one\n- [x] two\n"]);
    CHECK("clears it again", PataTick(a, 2, NO, @"- [x] one", &e) && [Now(a) isEqual:@"# Hi\n\n- [ ] one\n- [x] two\n"]);
    CHECK("leaves a line that moved", !PataTick(a, 3, YES, @"- [ ] one", &e) && [e isEqual:@"ESTALE"]);
    CHECK("leaves a box that is already so", !PataTick(a, 3, YES, @"- [x] two", &e) && [e isEqual:@"ESTALE"]);
    CHECK("leaves a line that is not a task", !PataTick(a, 0, YES, @"# Hi", &e) && !PataTick(a, 99, YES, @"", &e) && !PataTick(Put(@"t.txt", "- [ ] x", -1), 0, YES, @"- [ ] x", &e));
    NSString *c = Put(@"c.md", "\xEF\xBB\xBF" "a\r\nb\r> 1. [ ] \xE0\xA6\x95\xE0\xA6\xBE\xE0\xA6\x9C [ ]\r\nz", -1);
    CHECK("keeps other line ends, marks and scripts as they were", PataTick(c, 2, YES, @"> 1. [ ] \u0995\u09BE\u099C [ ]", &e) && [[NSData dataWithContentsOfFile:c] isEqual:[NSData dataWithContentsOfFile:Put(@"c2.md", "\xEF\xBB\xBF" "a\r\nb\r> 1. [x] \xE0\xA6\x95\xE0\xA6\xBE\xE0\xA6\x9C [ ]\r\nz", -1)]]);
    NSString *link = [dir stringByAppendingPathComponent:@"link.md"];
    symlink("a.md", link.fileSystemRepresentation);
    chmod(a.fileSystemRepresentation, 0640);
    PataTick(link, 2, YES, @"- [ ] one", &e);
    struct stat s, l; stat(a.fileSystemRepresentation, &s); lstat(link.fileSystemRepresentation, &l);
    CHECK("a tick through a link keeps the link and the permissions", S_ISLNK(l.st_mode) && (s.st_mode & 0777) == 0640 && [Now(a) hasPrefix:@"# Hi\n\n- [x] one"]);

    Put(@"p/README.md", "x", -1); Put(@"p/.claude/commands/go.md", "x", -1); Put(@"p/node_modules/m/README.md", "x", -1); Put(@"p/.git/x.md", "x", -1); Put(@"p/a/b/n.markdown", "x", -1); Put(@"p/a/n.txt", "x", -1);
    symlink("..", [dir stringByAppendingPathComponent:@"p/a/loop"].fileSystemRepresentation);
    NSDictionary *found = PataScan([dir stringByAppendingPathComponent:@"p"], &e);
    NSMutableArray *names = [NSMutableArray array];
    for (NSString *f in found[@"files"]) [names addObject:[f substringFromIndex:dir.length + 3]];
    [names sortUsingSelector:@selector(compare:)];
    CHECK("finds Markdown, dot folders too, without other people's code or loops", [names isEqual:@[@".claude/commands/go.md", @"README.md", @"a/b/n.markdown"]] && ![found[@"full"] boolValue]);
    CHECK("says when a folder is gone", !PataScan([dir stringByAppendingPathComponent:@"nope"], &e) && [e isEqual:@"ENOENT"]);
    CHECK("knows noise", PataIsNoise(@"/x/node_modules/y/README.md") && PataIsNoise(@"/Users/t/Library/a.md") && !PataIsNoise(@"/Users/t/code/build.md"));

    CHECK("knows pictures by their bytes", [PataPictureType([NSData dataWithBytes:"\x89PNG\r\n\x1a\n0000" length:12]) isEqual:@"image/png"] && [PataPictureType([@"<?xml version='1.0'?>\n<svg xmlns='x'/>" dataUsingEncoding:NSUTF8StringEncoding]) isEqual:@"image/svg+xml"]);
    CHECK("sends nothing that is not a picture", !PataPictureType([NSData dataWithContentsOfFile:@"/etc/passwd"]) && !PataPictureType([@"<html><svg></svg><script>1</script>" dataUsingEncoding:NSUTF8StringEncoding]) && !PataPictureType([@"# <svg" dataUsingEncoding:NSUTF8StringEncoding]) && !PataPictureType([NSData data]));
    NSString *r = PataRecordFile(@"/k", @"../../etc/x");
    CHECK("record names cannot leave their folder", [r hasPrefix:@"/k/files/"] && r.pathComponents.count == 4 && ![r isEqual:PataRecordFile(@"/k", @"../../etc/y")] && [PataRecordFile(@"/k", @"prefs") isEqual:@"/k/prefs.json"]);
    CHECK("runs a tool with odd arguments as plain text", [PataRun(@"/bin/echo", @[@"$(id); `x` \"q\""], 5) isEqual:@"$(id); `x` \"q\"\n"]);
    CHECK("a tool that fails gives nothing", !PataRun(@"/usr/bin/false", @[], 5) && !PataRun(@"/no/such", @[], 5));
    [[NSFileManager defaultManager] removeItemAtPath:dir error:NULL];
    printf(bad ? "%d failed\n" : "all passed\n", bad);
  }
  return bad ? 1 : 0;
}
