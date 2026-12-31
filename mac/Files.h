// What Pata may do with files. Plain Foundation and POSIX, so it can be tested away from a Mac.
// Each function returns nil and a short code ("ENOENT", "EACCES", "ETYPE"...) when it will not or cannot.
#import <Foundation/Foundation.h>

NSDictionary *PataStat(NSString *path, NSString **error);
/// Text of a Markdown or plain-text file: { text, size, mtime }. Other kinds of file are refused.
NSDictionary *PataRead(NSString *path, NSString **error);
/// Every Markdown file under a folder: { files, full }.
NSDictionary *PataScan(NSString *root, NSString **error);
/// Changes one byte: the space or x in a task's brackets, if the line still reads as `expected`.
NSDictionary *PataTick(NSString *path, NSInteger line, BOOL on, NSString *expected, NSString **error);
/// The picture type of some bytes, or nil if they are not a picture.
NSString *PataPictureType(NSData *bytes);
BOOL PataIsMarkdown(NSString *path);
/// True for files inside folders that hold other people's code or caches.
BOOL PataIsNoise(NSString *path);
/// Where a record is kept. The name is made from the key, so no key can point outside the folder.
NSString *PataRecordFile(NSString *folder, NSString *key);
/// Runs one of the Mac's own tools with fixed arguments and returns what it printed, or nil if it failed.
NSString *PataRun(NSString *program, NSArray *arguments, double seconds);
