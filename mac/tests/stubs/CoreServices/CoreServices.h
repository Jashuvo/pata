#include <dispatch/dispatch.h>
#include <stdbool.h>
#import <Foundation/Foundation.h>
typedef const struct __CFArray *CFArrayRef;
typedef const struct __CFAllocator *CFAllocatorRef;
extern const CFAllocatorRef kCFAllocatorDefault;
typedef struct __FSEventStream *FSEventStreamRef;
typedef const struct __FSEventStream *ConstFSEventStreamRef;
typedef unsigned int FSEventStreamEventFlags, FSEventStreamCreateFlags;
typedef unsigned long long FSEventStreamEventId;
typedef struct { long version; void *info; const void *(*retain)(const void *); void (*release)(const void *); void *(*copyDescription)(const void *); } FSEventStreamContext;
typedef void (*FSEventStreamCallback)(ConstFSEventStreamRef, void *, size_t, void *, const FSEventStreamEventFlags *, const FSEventStreamEventId *);
FSEventStreamRef FSEventStreamCreate(CFAllocatorRef, FSEventStreamCallback, FSEventStreamContext *, CFArrayRef, FSEventStreamEventId, double, FSEventStreamCreateFlags);
void FSEventStreamSetDispatchQueue(FSEventStreamRef, dispatch_queue_t);
unsigned char FSEventStreamStart(FSEventStreamRef);
void FSEventStreamStop(FSEventStreamRef), FSEventStreamInvalidate(FSEventStreamRef), FSEventStreamRelease(FSEventStreamRef);
#define kFSEventStreamEventIdSinceNow 0xFFFFFFFFFFFFFFFFULL
enum { kFSEventStreamCreateFlagUseCFTypes = 1, kFSEventStreamCreateFlagNoDefer = 2, kFSEventStreamCreateFlagFileEvents = 0x10,
  kFSEventStreamEventFlagMustScanSubDirs = 1, kFSEventStreamEventFlagRootChanged = 0x20, kFSEventStreamEventFlagItemCreated = 0x100, kFSEventStreamEventFlagItemRemoved = 0x200, kFSEventStreamEventFlagItemRenamed = 0x800, kFSEventStreamEventFlagItemIsDir = 0x20000 };
