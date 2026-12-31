#import "Files.h"
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <pthread.h>
#include <sys/stat.h>
#include <unistd.h>

static const long long kMostText = 25000000, kMostFiles = 5000, kMostFolders = 20000;

static NSString *Code(int e) {
  switch (e) {
    case ENOENT: case ENOTDIR: return @"ENOENT";
    case EACCES: case EPERM: return @"EACCES";
    case EISDIR: return @"EISDIR";
    default: return [NSString stringWithFormat:@"EIO %d", e];
  }
}
static id Fail(NSString **error, NSString *code) { if (error) *error = code; return nil; }
static double Millis(const struct stat *s) {
#ifdef __APPLE__
  return s->st_mtimespec.tv_sec * 1000.0 + s->st_mtimespec.tv_nsec / 1000000;
#else
  return s->st_mtim.tv_sec * 1000.0 + s->st_mtim.tv_nsec / 1000000;
#endif
}
static NSDictionary *Facts(const struct stat *s) {
  return @{ @"size": @((long long)s->st_size), @"mtime": @(Millis(s)), @"folder": @(S_ISDIR(s->st_mode) ? YES : NO) };
}
static BOOL Among(NSString *word, NSArray *list) { return [list containsObject:word.lowercaseString]; }

BOOL PataIsMarkdown(NSString *path) {
  return Among(path.pathExtension, @[@"md", @"markdown", @"mdown", @"mkd", @"mkdn", @"mdwn", @"mdx", @"mdc", @"rmd", @"qmd"]);
}
static BOOL MayRead(NSString *path) {
  if (PataIsMarkdown(path) || Among(path.pathExtension, @[@"txt", @"text", @"rst", @"org"])) return YES;
  return path.pathExtension.length == 0 && Among(path.lastPathComponent, @[@"license", @"licence", @"copying", @"notice", @"authors", @"changelog", @"makefile", @"dockerfile", @"readme"]);
}
static NSArray *noise;
static void MakeNoise(void) {
  noise = [[NSArray alloc] initWithObjects:@"node_modules", @".git", @".hg", @".svn", @".trash", @"pods", @".venv", @"venv", @"__pycache__", @"site-packages", @"dist", @"build", @"target", @".next", @".cache", @".gradle", @"deriveddata", @".idea", @"bower_components", @".godot", @".terraform", @"coverage", @".npm", @".cargo", nil];
}
static NSArray *Noise(void) {
  static pthread_once_t once = PTHREAD_ONCE_INIT;
  pthread_once(&once, MakeNoise);
  return noise;
}
BOOL PataIsNoise(NSString *path) {
  for (NSString *part in path.stringByDeletingLastPathComponent.pathComponents) if (Among(part, Noise()) || [part isEqualToString:@"Library"]) return YES;
  return NO;
}

NSDictionary *PataStat(NSString *path, NSString **error) {
  struct stat s;
  if (![path isAbsolutePath] || stat(path.fileSystemRepresentation, &s) != 0) return Fail(error, [path isAbsolutePath] ? Code(errno) : @"ENOENT");
  return Facts(&s);
}

/// Opens an ordinary file. Pipes and devices are refused, because reading one can wait for ever.
static NSData *Bytes(NSString *path, long long most, struct stat *s, NSString **error) {
  int fd = open(path.fileSystemRepresentation, O_RDONLY | O_NONBLOCK | O_CLOEXEC);
  if (fd < 0) return Fail(error, Code(errno));
  if (fstat(fd, s) != 0 || !S_ISREG(s->st_mode)) { NSString *why = S_ISDIR(s->st_mode) ? @"EISDIR" : @"ETYPE"; close(fd); return Fail(error, why); }
  if (s->st_size > most) { close(fd); return Fail(error, @"EFBIG"); }
  NSMutableData *data = [NSMutableData dataWithLength:(NSUInteger)s->st_size];
  size_t got = 0;
  while (got < data.length) {
    ssize_t n = read(fd, (char *)data.mutableBytes + got, data.length - got);
    if (n < 0 && errno == EINTR) continue;
    if (n < 0) { int e = errno; close(fd); return Fail(error, Code(e)); }
    if (n == 0) break;
    got += (size_t)n;
  }
  close(fd);
  data.length = got;
  return data;
}

static NSString *Decode(NSData *data) {
  const unsigned char *b = data.bytes;
  if (data.length >= 2 && ((b[0] == 0xFF && b[1] == 0xFE) || (b[0] == 0xFE && b[1] == 0xFF))) return [[NSString alloc] initWithData:data encoding:NSUTF16StringEncoding];
  if (data.length && memchr(b, 0, MIN(data.length, (NSUInteger)8000))) return nil; // not text
  NSString *text = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
  return text ? text : [[NSString alloc] initWithData:data encoding:NSWindowsCP1252StringEncoding];
}

NSDictionary *PataRead(NSString *path, NSString **error) {
  if (![path isAbsolutePath] || !MayRead(path)) return Fail(error, @"ETYPE");
  struct stat s;
  NSData *data = Bytes(path, kMostText, &s, error);
  if (!data) return nil;
  NSString *text = Decode(data);
  if (!text) return Fail(error, @"ETYPE");
  return @{ @"text": text, @"size": @((long long)s.st_size), @"mtime": @(Millis(&s)) };
}

NSDictionary *PataScan(NSString *root, NSString **error) {
  if (![root isAbsolutePath]) return Fail(error, @"ENOENT");
  NSMutableArray *found = [NSMutableArray array], *folders = [NSMutableArray arrayWithObject:root];
  BOOL full = NO;
  int failed = 0;
  for (NSUInteger i = 0; i < folders.count && !full; i++) {
    @autoreleasepool {
      NSString *folder = folders[i];
      DIR *d = opendir(folder.fileSystemRepresentation);
      if (!d) { if (i == 0) failed = errno; continue; }
      struct dirent *e;
      while ((e = readdir(d))) {
        if (e->d_name[0] == '.' && (!e->d_name[1] || (e->d_name[1] == '.' && !e->d_name[2]))) continue;
        NSString *name = [NSString stringWithUTF8String:e->d_name];
        if (!name) continue;
        NSString *path = [folder stringByAppendingPathComponent:name];
        int type = e->d_type;
        if (type == DT_LNK || type == DT_UNKNOWN) { // a link to a file counts; a link to a folder could go round in circles
          struct stat s;
          if ((type == DT_LNK ? stat : lstat)(path.fileSystemRepresentation, &s) != 0) continue;
          type = S_ISREG(s.st_mode) ? DT_REG : S_ISDIR(s.st_mode) && type == DT_UNKNOWN ? DT_DIR : DT_UNKNOWN;
        }
        if (type == DT_DIR) {
          if (Among(name, Noise())) continue;
          if (folders.count >= kMostFolders) { full = YES; break; }
          [folders addObject:path];
        } else if (type == DT_REG && PataIsMarkdown(name)) {
          if (found.count >= kMostFiles) { full = YES; break; }
          [found addObject:path];
        }
      }
      closedir(d);
    }
  }
  if (failed) return Fail(error, Code(failed));
  return @{ @"files": found, @"full": @(full) };
}

NSDictionary *PataTick(NSString *path, NSInteger line, BOOL on, NSString *expected, NSString **error) {
  if (![path isAbsolutePath] || !PataIsMarkdown(path)) return Fail(error, @"ETYPE");
  struct stat s;
  NSData *data = Bytes(path, kMostText, &s, error);
  if (!data) return nil;
  const char *b = data.bytes;
  NSUInteger from = 0, end = data.length;
  if (data.length >= 3 && !memcmp(b, "\xEF\xBB\xBF", 3)) from = 3;
  for (NSInteger n = 0; n < line; n++) { // lines end at \n, \r\n or \r, as in the reader
    while (from < end && b[from] != '\n' && b[from] != '\r') from++;
    if (from >= end) return Fail(error, @"ESTALE");
    from += (b[from] == '\r' && from + 1 < end && b[from + 1] == '\n') ? 2 : 1;
  }
  NSUInteger to = from;
  while (to < end && b[to] != '\n' && b[to] != '\r') to++;
  NSString *text = [[NSString alloc] initWithData:[data subdataWithRange:NSMakeRange(from, to - from)] encoding:NSUTF8StringEncoding];
  if (!text || ![text isEqualToString:expected]) return Fail(error, @"ESTALE");
  NSRegularExpression *task = [NSRegularExpression regularExpressionWithPattern:@"^(?:[\\s>]*(?:[-*+]|\\d{1,9}[.)])\\s+)+\\[([ xX])\\](?=\\s|$)" options:0 error:NULL];
  NSTextCheckingResult *hit = [task firstMatchInString:text options:0 range:NSMakeRange(0, text.length)];
  if (!hit) return Fail(error, @"ESTALE");
  NSRange box = [hit rangeAtIndex:1];
  BOOL was = ![[text substringWithRange:box] isEqualToString:@" "];
  if (was == on) return Fail(error, @"ESTALE");
  off_t at = (off_t)(from + strlen([text substringToIndex:box.location].UTF8String));
  int fd = open(path.fileSystemRepresentation, O_RDWR | O_CLOEXEC);
  if (fd < 0) return Fail(error, Code(errno));
  // One last look at the very bytes, then one byte is written in place: links, permissions and tags all stay as they are.
  char now[3];
  BOOL same = pread(fd, now, 3, at - 1) == 3 && now[0] == '[' && now[1] == b[at] && now[2] == ']';
  BOOL done = same && pwrite(fd, on ? "x" : " ", 1, at) == 1;
  close(fd);
  if (!done) return Fail(error, same ? @"EACCES" : @"ESTALE");
  return PataRead(path, error);
}

NSString *PataPictureType(NSData *data) {
  const unsigned char *b = data.bytes;
  NSUInteger n = data.length;
  if (n < 12) return nil;
  if (!memcmp(b, "\x89PNG", 4)) return @"image/png";
  if (!memcmp(b, "\xFF\xD8\xFF", 3)) return @"image/jpeg";
  if (!memcmp(b, "GIF8", 4)) return @"image/gif";
  if (!memcmp(b, "RIFF", 4) && !memcmp(b + 8, "WEBP", 4)) return @"image/webp";
  if (!memcmp(b + 4, "ftyp", 4)) return !memcmp(b + 8, "avi", 3) ? @"image/avif" : !memcmp(b + 8, "hei", 3) || !memcmp(b + 8, "mif1", 4) ? @"image/heic" : nil;
  if (!memcmp(b, "BM", 2)) return @"image/bmp";
  if (!memcmp(b, "\0\0\1\0", 4)) return @"image/x-icon";
  if (!memcmp(b, "II*\0", 4) || !memcmp(b, "MM\0*", 4)) return @"image/tiff";
  NSString *head = [[NSString alloc] initWithData:[data subdataWithRange:NSMakeRange(0, MIN(n, (NSUInteger)4096))] encoding:NSISOLatin1StringEncoding].lowercaseString;
  NSString *start = [head stringByTrimmingCharactersInSet:[NSCharacterSet characterSetWithCharactersInString:@" \t\r\n\u00EF\u00BB\u00BF"]];
  BOOL markup = [start hasPrefix:@"<svg"] || [start hasPrefix:@"<?xml"] || [start hasPrefix:@"<!--"] || [start hasPrefix:@"<!doctype svg"];
  return markup && [head rangeOfString:@"<svg"].location != NSNotFound ? @"image/svg+xml" : nil;
}

NSString *PataRecordFile(NSString *folder, NSString *key) {
  if ([key isEqualToString:@"prefs"] || [key isEqualToString:@"index"]) return [folder stringByAppendingPathComponent:[key stringByAppendingString:@".json"]];
  unsigned long long a = 14695981039346656037ULL, c = 1099511628211ULL * 31 + 7;
  for (const unsigned char *p = (const unsigned char *)key.UTF8String; *p; p++) { a = (a ^ *p) * 1099511628211ULL; c = (c + *p) * 6364136223846793005ULL + 1442695040888963407ULL; }
  return [folder stringByAppendingPathComponent:[NSString stringWithFormat:@"files/%016llx%016llx.json", a, c]];
}

NSString *PataRun(NSString *program, NSArray *arguments, double seconds) {
  if (access(program.fileSystemRepresentation, X_OK) != 0) return nil;
  NSTask *task = [[NSTask alloc] init];
  NSPipe *out = [NSPipe pipe];
  task.launchPath = program;
  task.arguments = arguments;
  task.standardOutput = out;
  task.standardError = [NSFileHandle fileHandleWithNullDevice];
  task.standardInput = [NSFileHandle fileHandleWithNullDevice];
  task.environment = @{ @"HOME": NSHomeDirectory(), @"PATH": @"/usr/bin:/bin", @"LC_ALL": @"en_US.UTF-8", @"GIT_OPTIONAL_LOCKS": @"0", @"GIT_NO_LAZY_FETCH": @"1", @"GIT_TERMINAL_PROMPT": @"0" };
  @try { [task launch]; } @catch (NSException *e) { return nil; }
#ifdef __APPLE__
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(seconds * NSEC_PER_SEC)), dispatch_get_global_queue(QOS_CLASS_UTILITY, 0), ^{ if (task.isRunning) [task terminate]; });
#endif
  NSData *data = [[out fileHandleForReading] readDataToEndOfFile];
  [task waitUntilExit];
  if (task.terminationStatus != 0 || data.length > 30000000) return nil;
  NSString *text = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
  return text ? text : [[NSString alloc] initWithData:data encoding:NSWindowsCP1252StringEncoding];
}
