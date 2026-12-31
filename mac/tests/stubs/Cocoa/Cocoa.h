// Outlines of the newer AppKit calls that main.m uses and GNUstep's headers lack, for type-checking on Linux only.
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Weverything"
#import <AppKit/AppKit.h>
#pragma clang diagnostic pop
#include <dispatch/dispatch.h>
#include <limits.h>
#include <stdlib.h>
#undef YES
#undef NO
#define YES __objc_yes
#define NO __objc_no
@class UTType;
@interface NSWorkspaceOpenConfiguration : NSObject
+ (instancetype)configuration;
@end
@interface NSWorkspace (Newer)
@property (class, readonly, strong) NSWorkspace *sharedWorkspace;
- (NSURL *)URLForApplicationWithBundleIdentifier:(NSString *)bundleIdentifier;
- (NSURL *)URLForApplicationToOpenContentType:(UTType *)contentType;
- (void)setDefaultApplicationAtURL:(NSURL *)applicationURL toOpenContentType:(UTType *)contentType completionHandler:(void (^)(NSError *error))completionHandler;
- (void)openURLs:(NSArray<NSURL *> *)urls withApplicationAtURL:(NSURL *)applicationURL configuration:(NSWorkspaceOpenConfiguration *)configuration completionHandler:(void (^)(NSRunningApplication *app, NSError *error))completionHandler;
- (void)activateFileViewerSelectingURLs:(NSArray<NSURL *> *)fileURLs;
@end
typedef NS_ENUM(NSInteger, NSWindowTitleVisibility) { NSWindowTitleVisible, NSWindowTitleHidden };
typedef NSUInteger NSEventModifierFlags;
enum : NSUInteger { NSEventModifierFlagShift = 1 << 17, NSEventModifierFlagControl = 1 << 18, NSEventModifierFlagOption = 1 << 19, NSEventModifierFlagCommand = 1 << 20, NSEventMaskLeftMouseDown = 1 << 1 };
enum { NSPrintingPaginationModeAutomatic, NSPrintingPaginationModeFit, NSPrintingPaginationModeClip };

typedef NS_ENUM(NSInteger, NSWindowTabbingMode) { NSWindowTabbingModeAutomatic, NSWindowTabbingModePreferred, NSWindowTabbingModeDisallowed };
@interface NSWindow (Newer)
@property NSWindowTabbingMode tabbingMode;
@property NSWindowTitleVisibility titleVisibility;
@property BOOL titlebarAppearsTransparent;
@property (readonly, getter=isVisible) BOOL visible;
@property (readonly, getter=isMiniaturized) BOOL miniaturized;
- (void)performWindowDragWithEvent:(NSEvent *)event;
@end
@interface NSColor (Newer)
+ (NSColor *)colorWithSRGBRed:(CGFloat)red green:(CGFloat)green blue:(CGFloat)blue alpha:(CGFloat)alpha;
@end
@interface NSPasteboard (Newer)
@property (class, readonly, strong) NSPasteboard *generalPasteboard;
- (NSInteger)clearContents;
- (NSArray *)readObjectsForClasses:(NSArray<Class> *)classArray options:(NSDictionary *)options;
@end
extern NSString *const NSPasteboardURLReadingFileURLsOnlyKey;
@interface NSDraggingInfoOutline : NSObject
@end
@interface NSSavePanel (Newer)
@property (copy) NSArray<UTType *> *allowedContentTypes;
@property (copy) NSString *nameFieldStringValue;
@property (copy) NSString *message;
- (void)beginSheetModalForWindow:(NSWindow *)window completionHandler:(void (^)(NSInteger result))handler;
@end
@interface NSMenuItem (Newer)
@property (class, readonly, strong) NSMenuItem *separatorItem;
@property (getter=isHidden) BOOL hidden;
@property BOOL allowsKeyEquivalentWhenHidden;
@end
@interface NSApplication (Newer)
@property (class, readonly, strong) NSApplication *sharedApplication;
@property (strong) NSMenu *helpMenu;
- (void)activate;
- (BOOL)setActivationPolicy:(NSInteger)activationPolicy;
@end
@interface NSPrintInfo (Newer)
@property (class, strong) NSPrintInfo *sharedPrintInfo;
@end
@interface NSEvent (Newer)
@property (class, readonly) NSUInteger pressedMouseButtons;
+ (id)addLocalMonitorForEventsMatchingMask:(NSUInteger)mask handler:(NSEvent *(^)(NSEvent *event))block;
@end
@interface NSFileManager (Newer)
@property (class, readonly, strong) NSFileManager *defaultManager;
@end
@interface NSBundle (Newer)
@property (class, readonly, strong) NSBundle *mainBundle;
@end
@interface NSProcessInfo (Newer)
@property (class, readonly, strong) NSProcessInfo *processInfo;
@end
@interface NSString (Newer)
- (NSString *)stringByAddingPercentEncodingWithAllowedCharacters:(NSCharacterSet *)allowedCharacters;
@property (readonly, copy) NSString *stringByRemovingPercentEncoding;
@property (getter=isAbsolutePath, readonly) BOOL absolutePath;
@end
@interface NSCharacterSet (Newer)
@property (class, readonly, copy) NSCharacterSet *URLPathAllowedCharacterSet;
+ (NSCharacterSet *)characterSetWithCharactersInString:(NSString *)aString;
@property (class, readonly, copy) NSCharacterSet *whitespaceAndNewlineCharacterSet;
@property (readonly, copy) NSCharacterSet *invertedSet;
@end
@interface NSMenu (Newer)
- (NSMenuItem *)addItemWithTitle:(NSString *)string action:(SEL)selector keyEquivalent:(NSString *)charCode;
@end
@interface NSURLSessionConfiguration : NSObject
@property (class, readonly, strong) NSURLSessionConfiguration *ephemeralSessionConfiguration;
@property NSUInteger HTTPCookieAcceptPolicy;
@property BOOL HTTPShouldSetCookies;
@property NSTimeInterval timeoutIntervalForRequest, timeoutIntervalForResource;
@end
@interface NSURLSessionTask : NSObject
- (void)resume;
@end
@interface NSURLSession : NSObject
+ (NSURLSession *)sessionWithConfiguration:(NSURLSessionConfiguration *)configuration;
- (NSURLSessionTask *)dataTaskWithURL:(NSURL *)url completionHandler:(void (^)(NSData *data, NSURLResponse *response, NSError *error))completionHandler;
@end
typedef NS_ENUM(NSUInteger, NSDataReadingOptions) { NSDataReadingMappedIfSafe = 1 };
@interface NSData (Newer)
+ (instancetype)dataWithContentsOfFile:(NSString *)path options:(NSDataReadingOptions)readOptionsMask error:(NSError **)errorPtr;
@end
@interface NSWindow (PataAppearance)
@property (strong) NSAppearance *appearance;
@end
