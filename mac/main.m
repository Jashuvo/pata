// Pata: the Mac side. One window with the system's web view in it, showing files from inside this app.
//
// The page can ask only for what -handle:reply: lists. It cannot run a program of its choosing, write a file of its
// choosing or reach the network, except for a picture the reader said yes to. Nothing here polls: file changes come
// from FSEvents, and the app quits when its window closes.
#import <Cocoa/Cocoa.h>
#import <CoreServices/CoreServices.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
#import <WebKit/WebKit.h>
#import "Files.h"

static NSString *const kMarkdownType = @"net.daringfireball.markdown";
typedef void (^PataReply)(id _Nullable answer, NSString *_Nullable error);

static void InBackground(id (^work)(NSString **error), PataReply reply) {
  dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
    @autoreleasepool {
      NSString *error = nil;
      id answer = work(&error);
      dispatch_async(dispatch_get_main_queue(), ^{ reply(error ? nil : answer, error); });
    }
  });
}
static void OpenOnTheWeb(NSURL *url) {
  NSString *scheme = url.scheme.lowercaseString;
  if ([scheme isEqualToString:@"https"] || [scheme isEqualToString:@"http"]) [NSWorkspace.sharedWorkspace openURL:url];
}
static NSColor *ColourFromHex(NSString *hex) {
  unsigned int v = 0;
  if (hex.length != 7 || ![[NSScanner scannerWithString:[hex substringFromIndex:1]] scanHexInt:&v]) return nil;
  return [NSColor colorWithSRGBRed:((v >> 16) & 255) / 255.0 green:((v >> 8) & 255) / 255.0 blue:(v & 255) / 255.0 alpha:1];
}

#pragma mark - The web view, which also takes dropped files

@interface PataWebView : WKWebView
@property (nonatomic, copy) void (^onDrop)(NSArray<NSString *> *paths);
@property (nonatomic, copy) void (^onHover)(BOOL over);
@property (nonatomic, copy) NSArray<NSString *> *dragged;
@end

@implementation PataWebView
- (NSDragOperation)draggingEntered:(id<NSDraggingInfo>)sender {
  NSMutableArray<NSString *> *paths = [NSMutableArray array];
  for (NSURL *url in [sender.draggingPasteboard readObjectsForClasses:@[NSURL.class] options:@{ NSPasteboardURLReadingFileURLsOnlyKey: @YES }]) if (url.path) [paths addObject:url.path];
  self.dragged = paths;
  if (!paths.count) return [super draggingEntered:sender];
  if (self.onHover) self.onHover(YES);
  return NSDragOperationCopy;
}
- (NSDragOperation)draggingUpdated:(id<NSDraggingInfo>)sender { return self.dragged.count ? NSDragOperationCopy : [super draggingUpdated:sender]; }
- (void)draggingExited:(id<NSDraggingInfo>)sender {
  if (self.dragged.count) { if (self.onHover) self.onHover(NO); } else [super draggingExited:sender];
}
- (BOOL)prepareForDragOperation:(id<NSDraggingInfo>)sender { return self.dragged.count ? YES : [super prepareForDragOperation:sender]; }
- (BOOL)performDragOperation:(id<NSDraggingInfo>)sender {
  if (!self.dragged.count) return [super performDragOperation:sender];
  if (self.onHover) self.onHover(NO);
  if (self.onDrop) self.onDrop(self.dragged);
  return YES;
}
@end

/// The empty corner beside the window's three buttons: it moves the window, as a title bar would.
@interface PataHandle : NSView
@end
@implementation PataHandle
- (BOOL)acceptsFirstMouse:(NSEvent *)event { return YES; }
- (void)mouseDown:(NSEvent *)event {
  if (event.clickCount == 2) [self.window performZoom:nil];
  else [self.window performWindowDragWithEvent:event];
}
@end

#pragma mark - pata:// addresses

/// pata://app/…    the app's own page, from inside the app
/// pata://image/…  a picture on this Mac, sent only if its bytes are a picture's
/// pata://web/…    a picture on the web, https only, without cookies
@interface PataScheme : NSObject <WKURLSchemeHandler>
@end

@implementation PataScheme {
  NSMutableSet<id<WKURLSchemeTask>> *_live;
  NSURLSession *_session;
  NSString *_root;
}
- (instancetype)init {
  if ((self = [super init])) {
    _live = [NSMutableSet set];
    _root = [NSBundle.mainBundle.resourcePath stringByAppendingPathComponent:@"web"].stringByStandardizingPath;
  }
  return self;
}
- (void)answer:(id<WKURLSchemeTask>)task data:(NSData *)data type:(NSString *)type headers:(NSDictionary<NSString *, NSString *> *)more {
  if (![_live containsObject:task]) return; // the page stopped waiting
  [_live removeObject:task];
  NSMutableDictionary<NSString *, NSString *> *headers = [@{ @"Content-Type": type ?: @"text/plain", @"X-Content-Type-Options": @"nosniff", @"Cache-Control": @"no-store" } mutableCopy];
  if (more) [headers addEntriesFromDictionary:more];
  headers[@"Content-Length"] = [NSString stringWithFormat:@"%lu", (unsigned long)data.length];
  NSHTTPURLResponse *response = [[NSHTTPURLResponse alloc] initWithURL:task.request.URL statusCode:data ? 200 : 404 HTTPVersion:@"HTTP/1.1" headerFields:headers];
  [task didReceiveResponse:response];
  [task didReceiveData:data ?: [NSData data]];
  [task didFinish];
}
- (void)webView:(WKWebView *)webView startURLSchemeTask:(id<WKURLSchemeTask>)task {
  [_live addObject:task];
  NSURL *url = task.request.URL;
  if ([url.host isEqualToString:@"app"]) [self app:task path:url.path];
  else if ([url.host isEqualToString:@"image"]) [self image:task path:url.path];
  else if ([url.host isEqualToString:@"web"]) [self web:task];
  else [self answer:task data:nil type:nil headers:nil];
}
- (void)webView:(WKWebView *)webView stopURLSchemeTask:(id<WKURLSchemeTask>)task { [_live removeObject:task]; }

- (void)app:(id<WKURLSchemeTask>)task path:(NSString *)path {
  NSString *file = [_root stringByAppendingPathComponent:path ?: @""].stringByStandardizingPath;
  NSDictionary *types = @{ @"html": @"text/html; charset=utf-8", @"js": @"text/javascript; charset=utf-8", @"css": @"text/css; charset=utf-8", @"woff2": @"font/woff2", @"json": @"application/json" };
  NSString *type = types[file.pathExtension];
  BOOL ours = [file hasPrefix:[_root stringByAppendingString:@"/"]] && type;
  NSData *data = ours ? [NSData dataWithContentsOfFile:file options:NSDataReadingMappedIfSafe error:NULL] : nil;
  // The page runs only the scripts inside this app. The diagram frame gets less still: no origin, no disk, no network.
  NSString *policy = [path isEqualToString:@"/diagram.html"]
    ? @"sandbox allow-scripts; default-src 'none'; script-src pata://app 'unsafe-eval'; style-src pata://app 'unsafe-inline'; img-src data:"
    : @"default-src 'none'; script-src 'self' pata://app; style-src 'self' pata://app 'unsafe-inline'; font-src 'self' pata://app; img-src pata: data: blob:; connect-src 'self' pata: blob:; frame-src 'self' pata://app; base-uri 'none'; form-action 'none'";
  [self answer:task data:data type:type headers:[file.pathExtension isEqualToString:@"html"] ? @{ @"Content-Security-Policy": policy } : @{ @"Access-Control-Allow-Origin": @"*" }];
}
- (void)picture:(NSData *)data for:(id<WKURLSchemeTask>)task {
  NSString *type = data ? PataPictureType(data) : nil;
  [self answer:task data:type ? data : nil type:type headers:@{ @"Content-Security-Policy": @"sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:", @"Access-Control-Allow-Origin": @"pata://app" }];
}
- (void)image:(id<WKURLSchemeTask>)task path:(NSString *)path {
  dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
    NSDictionary *facts = PataStat(path, NULL);
    NSData *data = facts && ![facts[@"folder"] boolValue] && [facts[@"size"] longLongValue] < 40000000 ? [NSData dataWithContentsOfFile:path options:NSDataReadingMappedIfSafe error:NULL] : nil;
    dispatch_async(dispatch_get_main_queue(), ^{ [self picture:data for:task]; });
  });
}
- (void)web:(id<WKURLSchemeTask>)task {
  NSString *encoded = [NSURLComponents componentsWithURL:task.request.URL resolvingAgainstBaseURL:NO].percentEncodedPath;
  NSString *address = encoded.length > 1 ? [encoded substringFromIndex:1].stringByRemovingPercentEncoding : nil;
  NSURL *url = address ? [NSURL URLWithString:address] : nil;
  if (![url.scheme.lowercaseString isEqualToString:@"https"] || !url.host.length || url.user || url.password) { [self answer:task data:nil type:nil headers:nil]; return; }
  if (!_session) {
    NSURLSessionConfiguration *plain = NSURLSessionConfiguration.ephemeralSessionConfiguration;
    plain.HTTPCookieAcceptPolicy = NSHTTPCookieAcceptPolicyNever;
    plain.HTTPShouldSetCookies = NO;
    plain.timeoutIntervalForRequest = 15;
    plain.timeoutIntervalForResource = 30;
    _session = [NSURLSession sessionWithConfiguration:plain];
  }
  [[_session dataTaskWithURL:url completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
    BOOL good = !error && [response.URL.scheme isEqualToString:@"https"] && data.length < 15000000 && (![response isKindOfClass:NSHTTPURLResponse.class] || ((NSHTTPURLResponse *)response).statusCode == 200);
    dispatch_async(dispatch_get_main_queue(), ^{ [self picture:good ? data : nil for:task]; });
  }] resume];
}
@end

#pragma mark - The app

@interface PataApp : NSObject <NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandlerWithReply>
- (void)disk:(NSArray<NSString *> *)paths flags:(const FSEventStreamEventFlags *)flags;
@end

static void DiskChanged(ConstFSEventStreamRef stream, void *app, size_t count, void *paths, const FSEventStreamEventFlags flags[], const FSEventStreamEventId ids[]) {
  [(__bridge PataApp *)app disk:(__bridge NSArray<NSString *> *)paths flags:flags];
}

@implementation PataApp {
  NSWindow *_window;
  PataWebView *_web;
  PataHandle *_handle;
  NSVisualEffectView *_glass;           // the Mac's see-through sidebar, behind the page when the Glass colours are on
  PataScheme *_scheme;
  NSString *_folder;                    // where records are kept
  NSMutableArray<NSString *> *_toOpen;  // files the Mac asked for before the page was ready
  NSEvent *_lastPress;
  id _pressMonitor;
  BOOL _ready;
  PataReply _printed;                   // waiting for the print panel to close
  FSEventStreamRef _stream;
  NSMutableDictionary<NSString *, NSString *> *_watched; // real path -> the path the page knows it by
  NSMutableDictionary<NSString *, NSString *> *_roots;   // the same, for folders
}

- (void)applicationWillFinishLaunching:(NSNotification *)note {
  _toOpen = [NSMutableArray array];
  NSURL *support = [NSFileManager.defaultManager URLForDirectory:NSApplicationSupportDirectory inDomain:NSUserDomainMask appropriateForURL:nil create:YES error:NULL];
  _folder = [support.path ?: NSTemporaryDirectory() stringByAppendingPathComponent:@"Pata"];
  NSString *elsewhere = NSProcessInfo.processInfo.environment[@"PATA_RECORDS"]; // for tools/pictures.sh: a copy that sees none of your own files
  if (elsewhere.length) _folder = elsewhere;
  [NSFileManager.defaultManager createDirectoryAtPath:[_folder stringByAppendingPathComponent:@"files"] withIntermediateDirectories:YES attributes:@{ NSFilePosixPermissions: @0700 } error:NULL];
  NSApp.mainMenu = [self menu];
}

- (void)applicationDidFinishLaunching:(NSNotification *)note {
  WKWebViewConfiguration *setup = [[WKWebViewConfiguration alloc] init];
  _scheme = [[PataScheme alloc] init];
  setup.websiteDataStore = WKWebsiteDataStore.nonPersistentDataStore; // nothing is cached or kept by the web view itself
  [setup setURLSchemeHandler:_scheme forURLScheme:@"pata"];
  [setup.userContentController addScriptMessageHandlerWithReply:self contentWorld:WKContentWorld.pageWorld name:@"pata"];

  NSRect frame = NSMakeRect(0, 0, 1240, 840);
  _window = [[NSWindow alloc] initWithContentRect:frame styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskClosable | NSWindowStyleMaskMiniaturizable | NSWindowStyleMaskResizable | NSWindowStyleMaskFullSizeContentView backing:NSBackingStoreBuffered defer:NO];
  _window.releasedWhenClosed = NO;
  _window.delegate = self;
  _window.title = @"Pata";
  _window.titleVisibility = NSWindowTitleHidden;
  _window.titlebarAppearsTransparent = YES;
  _window.tabbingMode = NSWindowTabbingModeDisallowed;
  _window.minSize = NSMakeSize(460, 380);
  _window.backgroundColor = ColourFromHex(@"#123c2d");
  [_window center];
  [_window setFrameAutosaveName:@"Pata"];

  NSView *content = [[NSView alloc] initWithFrame:frame];
  _web = [[PataWebView alloc] initWithFrame:content.bounds configuration:setup];
  _web.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
  _web.navigationDelegate = self;
  _web.UIDelegate = self;
  _web.allowsLinkPreview = NO;
  _web.underPageBackgroundColor = _window.backgroundColor;
  if (NSProcessInfo.processInfo.environment[@"PATA_INSPECT"]) _web.inspectable = YES;
  __weak PataApp *app = self;
  _web.onDrop = ^(NSArray<NSString *> *paths) { [app open:paths]; };
  _web.onHover = ^(BOOL over) { [app tell:@"dropping" with:@(over)]; };
  _glass = [[NSVisualEffectView alloc] initWithFrame:content.bounds];
  _glass.material = NSVisualEffectMaterialSidebar;
  _glass.blendingMode = NSVisualEffectBlendingModeBehindWindow;
  _glass.state = NSVisualEffectStateFollowsWindowActiveState;
  _glass.autoresizingMask = _web.autoresizingMask;
  _glass.hidden = YES;
  if ([_web respondsToSelector:NSSelectorFromString(@"_setDrawsBackground:")]) [_web setValue:@NO forKey:@"drawsBackground"]; // else the web view paints over the glass
  [content addSubview:_glass];
  _handle = [[PataHandle alloc] initWithFrame:NSMakeRect(0, content.bounds.size.height - 38, 264, 38)];
  _handle.autoresizingMask = NSViewMinYMargin | NSViewMaxXMargin;
  [content addSubview:_web];
  [content addSubview:_handle];
  _window.contentView = content;

  _pressMonitor = [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskLeftMouseDown handler:^NSEvent *(NSEvent *event) {
    PataApp *me = app;
    if (me) me->_lastPress = event;
    return event;
  }];
  [_web loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:@"pata://app/index.html"]]];
  // The page shows the window once it has drawn. If it never does, show the window anyway, so that nothing hides a fault.
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 2 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{ [app show]; });
}
- (void)show {
  if (_window.visible) return;
  // Before the window shows: later, it has already gone to the first field on the page, which is the search box.
  _window.initialFirstResponder = _web;
  [_window makeFirstResponder:_web];
  [_window makeKeyAndOrderFront:nil];
  [NSApp activate];
}

- (void)application:(NSApplication *)application openURLs:(NSArray<NSURL *> *)urls {
  NSMutableArray<NSString *> *paths = [NSMutableArray array];
  for (NSURL *url in urls) if (url.fileURL && url.path) [paths addObject:url.path];
  [self open:paths];
}
- (void)open:(NSArray<NSString *> *)paths {
  if (!paths.count) return;
  if (_ready) [self tell:@"open" with:paths]; else [_toOpen addObjectsFromArray:paths];
  if (_window.miniaturized) [_window deminiaturize:nil];
}
- (BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication *)application { return YES; }
- (BOOL)applicationSupportsSecureRestorableState:(NSApplication *)application { return YES; }
- (BOOL)applicationShouldHandleReopen:(NSApplication *)application hasVisibleWindows:(BOOL)visible { if (!visible) [_window makeKeyAndOrderFront:nil]; return YES; }
- (void)windowDidBecomeKey:(NSNotification *)note { if (_ready) [self tell:@"focus" with:nil]; }

- (NSApplicationTerminateReply)applicationShouldTerminate:(NSApplication *)application {
  if (!_ready) return NSTerminateNow;
  _ready = NO;
  __block BOOL answered = NO;
  void (^finish)(void) = ^{ if (answered) return; answered = YES; [NSApp replyToApplicationShouldTerminate:YES]; };
  [_web callAsyncJavaScript:@"return await pata.flush()" arguments:nil inFrame:nil inContentWorld:WKContentWorld.pageWorld completionHandler:^(id done, NSError *error) { finish(); }];
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, NSEC_PER_SEC), dispatch_get_main_queue(), finish); // never hold up a shutdown
  return NSTerminateLater;
}

/// Calls pata.<name>(value) in the page.
- (void)tell:(NSString *)name with:(id)value {
  NSData *json = value ? [NSJSONSerialization dataWithJSONObject:@[value] options:0 error:NULL] : nil;
  NSString *list = json ? [[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding] : @"[]";
  [_web evaluateJavaScript:[NSString stringWithFormat:@"void globalThis.pata?.%@(...%@)", name, list] completionHandler:nil];
}

#pragma mark Where the web view may go: nowhere

- (void)webView:(WKWebView *)webView decidePolicyForNavigationAction:(WKNavigationAction *)action decisionHandler:(void (^)(WKNavigationActionPolicy))decide {
  NSURL *url = action.request.URL;
  BOOL ours = [url.scheme isEqualToString:@"pata"] && [url.host isEqualToString:@"app"];
  WKFrameInfo *frame = action.targetFrame;
  if (ours && frame && [url.path isEqualToString:frame.mainFrame ? @"/index.html" : @"/diagram.html"]) { decide(WKNavigationActionPolicyAllow); return; }
  if (action.navigationType == WKNavigationTypeLinkActivated) OpenOnTheWeb(url);
  decide(WKNavigationActionPolicyCancel);
}
- (WKWebView *)webView:(WKWebView *)webView createWebViewWithConfiguration:(WKWebViewConfiguration *)configuration forNavigationAction:(WKNavigationAction *)action windowFeatures:(WKWindowFeatures *)features { return nil; }
- (void)webViewWebContentProcessDidTerminate:(WKWebView *)webView { _ready = NO; [webView reload]; }

#pragma mark What the page may ask for

- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)message replyHandler:(void (^)(id, NSString *))reply {
  WKSecurityOrigin *from = message.frameInfo.securityOrigin;
  NSDictionary *ask = message.body;
  if (!message.frameInfo.mainFrame || ![from.protocol isEqualToString:@"pata"] || ![from.host isEqualToString:@"app"] || ![ask isKindOfClass:NSDictionary.class]) { reply(nil, @"EPERM"); return; }
  [self handle:ask reply:reply];
}

- (void)handle:(NSDictionary *)ask reply:(PataReply)reply {
  NSString *(^text)(NSString *) = ^NSString *(NSString *key) { id v = ask[key]; return [v isKindOfClass:NSString.class] ? v : @""; };
  NSInteger (^number)(NSString *) = ^NSInteger(NSString *key) { id v = ask[key]; return [v isKindOfClass:NSNumber.class] ? [v integerValue] : 0; };
  NSArray<NSString *> *(^strings)(NSString *) = ^NSArray<NSString *> *(NSString *key) {
    NSMutableArray<NSString *> *all = [NSMutableArray array];
    if ([ask[key] isKindOfClass:NSArray.class]) for (id v in ask[key]) if ([v isKindOfClass:NSString.class]) [all addObject:v];
    return all;
  };
  NSString *op = text(@"op"), *path = text(@"path");
  BOOL (^is)(NSString *) = ^BOOL(NSString *name) { return [op isEqualToString:name]; };

  // Reading
  if (is(@"boot")) {
    NSArray *first = [_toOpen copy];
    [_toOpen removeAllObjects];
    NSString *(^kept)(NSString *) = ^NSString *(NSString *key) { return [NSString stringWithContentsOfFile:PataRecordFile(self->_folder, key) encoding:NSUTF8StringEncoding error:NULL] ?: @""; };
    reply(@{ @"prefs": kept(@"prefs"), @"index": kept(@"index"), @"open": first, @"home": NSHomeDirectory(), @"version": [NSBundle.mainBundle objectForInfoDictionaryKey:@"CFBundleShortVersionString"] ?: @"" }, nil);
  } else if (is(@"ready")) {
    _ready = YES;
    [self show];
    if (_toOpen.count) { [self tell:@"open" with:[_toOpen copy]]; [_toOpen removeAllObjects]; }
    reply(@YES, nil);
  } else if (is(@"stat")) InBackground(^id(NSString **e) { return PataStat(path, e); }, reply);
  else if (is(@"read")) InBackground(^id(NSString **e) { return PataRead(path, e); }, reply);
  else if (is(@"scan")) { NSString *root = text(@"root"); InBackground(^id(NSString **e) { return PataScan(root, e); }, reply); }
  else if (is(@"watch")) { [self watch:strings(@"files") roots:strings(@"roots")]; reply(@YES, nil); }
  else if (is(@"recent")) InBackground(^id(NSString **e) { return [PataApp recent]; }, reply);
  else if (is(@"findByName")) { NSString *words = text(@"words"); InBackground(^id(NSString **e) { return [PataApp find:words]; }, reply); }
  else if (is(@"commits")) InBackground(^id(NSString **e) { return [PataApp commits:path]; }, reply);
  else if (is(@"version")) { NSString *commit = text(@"commit"); InBackground(^id(NSString **e) { NSString *was = [PataApp version:commit of:path]; if (!was) *e = @"ENOENT"; return was; }, reply); }

  // Writing: one task's tick, Pata's own records, the clipboard, and a file where the reader says in a save panel
  else if (is(@"tick")) { NSInteger line = number(@"line"); BOOL on = number(@"on") != 0; NSString *expected = text(@"expected"); InBackground(^id(NSString **e) { return PataTick(path, line, on, expected, e); }, reply); }
  else if (is(@"storeGet")) { NSString *file = PataRecordFile(_folder, path); InBackground(^id(NSString **e) { return [NSString stringWithContentsOfFile:file encoding:NSUTF8StringEncoding error:NULL] ?: @""; }, reply); }
  else if (is(@"storePut")) { NSString *file = PataRecordFile(_folder, path), *json = text(@"json"); InBackground(^id(NSString **e) { if (![json writeToFile:file atomically:YES encoding:NSUTF8StringEncoding error:NULL]) *e = @"EIO"; return @YES; }, reply); }
  else if (is(@"storeDrop")) { [NSFileManager.defaultManager removeItemAtPath:PataRecordFile(_folder, path) error:NULL]; reply(@YES, nil); }
  else if (is(@"copy")) { [NSPasteboard.generalPasteboard clearContents]; reply(@([NSPasteboard.generalPasteboard setString:text(@"text") forType:NSPasteboardTypeString]), nil); }
  else if (is(@"save")) [self save:text(@"text") as:text(@"name") reply:reply];

  // The Mac's own panels and other apps
  else if (is(@"pickFiles")) [self pick:NO reply:reply];
  else if (is(@"pickFolder")) [self pick:YES reply:reply];
  else if (is(@"print")) [self print:reply];
  else if (is(@"reveal")) { if (PataStat(path, NULL)) [NSWorkspace.sharedWorkspace activateFileViewerSelectingURLs:@[[NSURL fileURLWithPath:path]]]; reply(@YES, nil); }
  else if (is(@"editors")) reply([self editors], nil);
  else if (is(@"edit")) [self edit:path in:text(@"editor") line:number(@"line") reply:reply];
  else if (is(@"isDefault")) reply(@([self isDefault]), nil);
  else if (is(@"makeDefault")) [self makeDefault:reply];

  // The window
  else if (is(@"frame")) { [self frame:ColourFromHex(text(@"colour")) rail:number(@"rail") glass:number(@"glass") != 0 look:text(@"look")]; reply(@YES, nil); }
  else if (is(@"drag")) { if (_lastPress && NSEvent.pressedMouseButtons & 1) [_window performWindowDragWithEvent:_lastPress]; reply(@YES, nil); }
  else if (is(@"zoom")) { [_window performZoom:nil]; reply(@YES, nil); }
  else if (is(@"close")) { reply(@YES, nil); [_window performClose:nil]; }
  else reply(nil, @"ENOSYS");
}

- (void)pick:(BOOL)folder reply:(PataReply)reply {
  NSOpenPanel *panel = [NSOpenPanel openPanel];
  panel.canChooseDirectories = folder;
  panel.canChooseFiles = !folder;
  panel.allowsMultipleSelection = !folder;
  if (folder) { panel.prompt = @"Add Folder"; panel.message = @"Choose a folder of Markdown files."; }
  else {
    NSMutableArray<UTType *> *types = [NSMutableArray arrayWithObject:UTTypePlainText];
    for (NSString *ending in @[@"md", @"markdown", @"mdx", @"mdown", @"mkd", @"mdc", @"rmd", @"qmd"]) { UTType *type = [UTType typeWithFilenameExtension:ending]; if (type) [types addObject:type]; }
    panel.allowedContentTypes = types;
  }
  [panel beginSheetModalForWindow:_window completionHandler:^(NSModalResponse answer) {
    NSMutableArray<NSString *> *paths = [NSMutableArray array];
    if (answer == NSModalResponseOK) for (NSURL *url in panel.URLs) if (url.path) [paths addObject:url.path];
    if (folder) reply(paths.firstObject, nil); else reply(paths, nil);
  }];
}
- (void)save:(NSString *)text as:(NSString *)name reply:(PataReply)reply {
  NSSavePanel *panel = [NSSavePanel savePanel];
  panel.nameFieldStringValue = name.lastPathComponent;
  panel.allowedContentTypes = @[UTTypeHTML];
  [panel beginSheetModalForWindow:_window completionHandler:^(NSModalResponse answer) {
    if (answer != NSModalResponseOK || !panel.URL) { reply(nil, nil); return; }
    NSError *error = nil;
    if ([text writeToURL:panel.URL atomically:YES encoding:NSUTF8StringEncoding error:&error]) reply(panel.URL.path, nil); else reply(nil, @"EIO");
  }];
}
- (void)print:(PataReply)reply {
  if (_printed) { reply(nil, @"EBUSY"); return; }
  _printed = [reply copy];
  NSPrintInfo *info = [NSPrintInfo.sharedPrintInfo copy];
  info.horizontalPagination = NSPrintingPaginationModeFit;
  info.verticalPagination = NSPrintingPaginationModeAutomatic;
  info.topMargin = info.bottomMargin = 40;
  info.leftMargin = info.rightMargin = 40;
  NSPrintOperation *job = [_web printOperationWithPrintInfo:info];
  job.view.frame = _web.bounds; // without a size, WebKit prints blank pages
  [job runOperationModalForWindow:_window delegate:self didRunSelector:@selector(printed:success:context:) contextInfo:NULL];
}
/** The page waits for this before it goes back to its own colours. */
- (void)printed:(NSPrintOperation *)job success:(BOOL)done context:(void *)context {
  PataReply reply = _printed;
  _printed = nil;
  if (reply) reply(@(done), nil);
}
- (void)frame:(NSColor *)colour rail:(NSInteger)width glass:(BOOL)glass look:(NSString *)look {
  _glass.hidden = !glass;
  if (glass) colour = NSColor.windowBackgroundColor;
  if (colour) { _window.backgroundColor = colour; _web.underPageBackgroundColor = colour; }
  NSAppearanceName name = [look isEqualToString:@"dark"] ? NSAppearanceNameDarkAqua : [look isEqualToString:@"light"] ? NSAppearanceNameAqua : nil;
  _window.appearance = name ? [NSAppearance appearanceNamed:name] : nil; // nil follows the Mac
  NSRect r = _handle.frame;
  r.size.width = MIN(MAX(width, 70), 400);
  _handle.frame = r;
}

#pragma mark Editors, and being the app for Markdown files

+ (NSArray<NSDictionary *> *)knownEditors {
  return @[ @{ @"name": @"Cursor", @"id": @"com.todesktop.230313mzl4w4u92", @"scheme": @"cursor" }, @{ @"name": @"VS Code", @"id": @"com.microsoft.VSCode", @"scheme": @"vscode" },
            @{ @"name": @"Windsurf", @"id": @"com.exafunction.windsurf", @"scheme": @"windsurf" }, @{ @"name": @"Zed", @"id": @"dev.zed.Zed", @"scheme": @"zed" },
            @{ @"name": @"Sublime Text", @"id": @"com.sublimetext.4" }, @{ @"name": @"BBEdit", @"id": @"com.barebones.bbedit" }, @{ @"name": @"Typora", @"id": @"abnerworks.Typora" },
            @{ @"name": @"Xcode", @"id": @"com.apple.dt.Xcode" }, @{ @"name": @"TextEdit", @"id": @"com.apple.TextEdit" } ];
}
- (NSArray<NSDictionary *> *)editors {
  NSMutableArray<NSDictionary *> *here = [NSMutableArray array];
  for (NSDictionary *editor in PataApp.knownEditors) if ([NSWorkspace.sharedWorkspace URLForApplicationWithBundleIdentifier:editor[@"id"]]) [here addObject:editor];
  return here;
}
- (void)edit:(NSString *)path in:(NSString *)identifier line:(NSInteger)line reply:(PataReply)reply {
  NSDictionary *editor = nil;
  for (NSDictionary *known in PataApp.knownEditors) if ([known[@"id"] isEqualToString:identifier]) editor = known;
  NSURL *app = editor ? [NSWorkspace.sharedWorkspace URLForApplicationWithBundleIdentifier:identifier] : nil;
  if (!app || !PataIsMarkdown(path) || !PataStat(path, NULL)) { reply(nil, @"ENOENT"); return; }
  NSURL *target = [NSURL fileURLWithPath:path];
  if (editor[@"scheme"]) { // these open at the line you were reading
    NSString *safe = [path stringByAddingPercentEncodingWithAllowedCharacters:NSCharacterSet.URLPathAllowedCharacterSet];
    target = [NSURL URLWithString:[NSString stringWithFormat:@"%@://file%@:%ld", editor[@"scheme"], safe, (long)MAX(line, 1)]] ?: target;
  }
  [NSWorkspace.sharedWorkspace openURLs:@[target] withApplicationAtURL:app configuration:[NSWorkspaceOpenConfiguration configuration] completionHandler:^(NSRunningApplication *running, NSError *error) {
    dispatch_async(dispatch_get_main_queue(), ^{ reply(error ? nil : @YES, error ? @"EIO" : nil); });
  }];
}
- (BOOL)isDefault {
  UTType *type = [UTType typeWithIdentifier:kMarkdownType];
  NSURL *now = type ? [NSWorkspace.sharedWorkspace URLForApplicationToOpenContentType:type] : nil;
  return now && [now.URLByResolvingSymlinksInPath isEqual:NSBundle.mainBundle.bundleURL.URLByResolvingSymlinksInPath];
}
- (void)makeDefault:(PataReply)reply {
  UTType *type = [UTType typeWithIdentifier:kMarkdownType];
  if (!type) { reply(nil, @"ENOENT"); return; }
  [NSWorkspace.sharedWorkspace setDefaultApplicationAtURL:NSBundle.mainBundle.bundleURL toOpenContentType:type completionHandler:^(NSError *error) {
    dispatch_async(dispatch_get_main_queue(), ^{ BOOL done = !error && [self isDefault]; reply(done ? @YES : nil, done ? nil : @"EPERM"); });
  }];
}

#pragma mark Spotlight and Git

+ (NSArray<NSString *> *)spotlight:(NSString *)query {
  NSMutableArray<NSString *> *paths = [NSMutableArray array];
  for (NSString *path in [PataRun(@"/usr/bin/mdfind", @[query], 8) componentsSeparatedByString:@"\n"]) if (PataIsMarkdown(path) && !PataIsNoise(path)) [paths addObject:path];
  return paths;
}
+ (NSArray<NSDictionary *> *)recent {
  NSMutableArray<NSDictionary *> *files = [NSMutableArray array];
  for (NSString *path in [self spotlight:@"kMDItemFSName == \"*.md\"c && kMDItemFSContentChangeDate >= $time.today(-21)"]) {
    NSDictionary *facts = PataStat(path, NULL);
    if (facts) [files addObject:@{ @"path": path, @"mtime": facts[@"mtime"] }];
    if (files.count >= 2000) break;
  }
  [files sortUsingDescriptors:@[[NSSortDescriptor sortDescriptorWithKey:@"mtime" ascending:NO]]];
  return [files subarrayWithRange:NSMakeRange(0, MIN(files.count, (NSUInteger)40))];
}
+ (NSArray<NSString *> *)find:(NSString *)words {
  NSMutableCharacterSet *plain = [NSMutableCharacterSet alphanumericCharacterSet];
  [plain addCharactersInString:@" -_."];
  NSString *name = [[words componentsSeparatedByCharactersInSet:plain.invertedSet] componentsJoinedByString:@""];
  if (name.length < 3) return @[];
  NSArray<NSString *> *found = [self spotlight:[NSString stringWithFormat:@"kMDItemFSName == \"*%@*\"cd && (kMDItemFSName == \"*.md\"c || kMDItemFSName == \"*.markdown\"c || kMDItemFSName == \"*.mdx\"c)", name]];
  return [found subarrayWithRange:NSMakeRange(0, MIN(found.count, (NSUInteger)30))];
}
/// Git is read only, by its real path, so macOS never offers to install it. Settings that let a repository run programs are off.
+ (NSString *)git:(NSArray<NSString *> *)arguments beside:(NSString *)path {
  if (!PataIsMarkdown(path) || !path.absolutePath) return nil;
  NSString *developer = [PataRun(@"/usr/bin/xcode-select", @[@"-p"], 3) stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
  for (NSString *git in @[[developer ?: @"/none" stringByAppendingPathComponent:@"usr/bin/git"], @"/opt/homebrew/bin/git", @"/usr/local/bin/git"]) {
    if (![NSFileManager.defaultManager isExecutableFileAtPath:git]) continue;
    NSArray<NSString *> *safe = @[@"--no-pager", @"-c", @"core.fsmonitor=false", @"-c", @"core.hooksPath=/dev/null", @"-c", @"log.showSignature=false", @"-c", @"protocol.allow=never", @"-C", path.stringByDeletingLastPathComponent];
    return PataRun(git, [safe arrayByAddingObjectsFromArray:arguments], 10);
  }
  return nil;
}
+ (NSArray<NSDictionary *> *)commits:(NSString *)path {
  NSMutableArray<NSDictionary *> *all = [NSMutableArray array];
  NSString *out = [self git:@[@"log", @"--no-show-signature", @"--format=%H%x09%ct%x09%s", @"-n", @"20", @"--", [@"./" stringByAppendingString:path.lastPathComponent]] beside:path];
  for (NSString *line in [out componentsSeparatedByString:@"\n"]) {
    NSArray<NSString *> *parts = [line componentsSeparatedByString:@"\t"];
    if (parts.count >= 3) [all addObject:@{ @"id": parts[0], @"at": @(parts[1].doubleValue * 1000), @"subject": [[parts subarrayWithRange:NSMakeRange(2, parts.count - 2)] componentsJoinedByString:@" "] }];
  }
  return all;
}
+ (NSString *)version:(NSString *)commit of:(NSString *)path {
  NSCharacterSet *other = [[NSCharacterSet characterSetWithCharactersInString:@"0123456789abcdef"] invertedSet];
  if (commit.length < 7 || commit.length > 64 || [commit rangeOfCharacterFromSet:other].location != NSNotFound) return nil;
  return [self git:@[@"cat-file", @"blob", [NSString stringWithFormat:@"%@:./%@", commit, path.lastPathComponent]] beside:path];
}

#pragma mark Changes on disk

static NSString *RealPath(NSString *path) {
  char real[PATH_MAX];
  NSString *found = realpath(path.fileSystemRepresentation, real) ? [NSFileManager.defaultManager stringWithFileSystemRepresentation:real length:strlen(real)] : path;
  return found.precomposedStringWithCanonicalMapping;
}
- (void)stopWatching {
  if (!_stream) return;
  FSEventStreamStop(_stream);
  FSEventStreamInvalidate(_stream);
  FSEventStreamRelease(_stream);
  _stream = NULL;
}
- (void)watch:(NSArray<NSString *> *)files roots:(NSArray<NSString *> *)roots {
  [self stopWatching];
  _watched = [NSMutableDictionary dictionary];
  _roots = [NSMutableDictionary dictionary];
  NSMutableSet<NSString *> *folders = [NSMutableSet set];
  for (NSString *root in roots) { NSString *real = RealPath(root); _roots[real] = root; [folders addObject:real]; }
  for (NSString *file in files) { NSString *real = RealPath(file); _watched[real] = file; [folders addObject:real.stringByDeletingLastPathComponent]; } // the folder, because editors save by swapping files
  if (!folders.count) return;
  FSEventStreamContext context = { 0, (__bridge void *)self, NULL, NULL, NULL };
  _stream = FSEventStreamCreate(kCFAllocatorDefault, &DiskChanged, &context, (__bridge CFArrayRef)folders.allObjects, kFSEventStreamEventIdSinceNow, 0.25, kFSEventStreamCreateFlagUseCFTypes | kFSEventStreamCreateFlagFileEvents | kFSEventStreamCreateFlagNoDefer);
  if (!_stream) return;
  FSEventStreamSetDispatchQueue(_stream, dispatch_get_main_queue());
  FSEventStreamStart(_stream);
}
- (void)disk:(NSArray<NSString *> *)paths flags:(const FSEventStreamEventFlags *)flags {
  NSMutableDictionary<NSString *, NSDictionary *> *news = [NSMutableDictionary dictionary];
  for (NSUInteger i = 0; i < paths.count; i++) {
    NSString *path = paths[i].precomposedStringWithCanonicalMapping;
    if (flags[i] & (kFSEventStreamEventFlagMustScanSubDirs | kFSEventStreamEventFlagRootChanged)) { news[@""] = @{ @"path": path, @"folder": @YES }; continue; }
    if (_watched[path]) { news[path] = @{ @"path": _watched[path], @"folder": @NO }; continue; }
    for (NSString *root in _roots) {
      if (![path hasPrefix:[root stringByAppendingString:@"/"]]) continue;
      NSString *inside = [path substringFromIndex:root.length];
      if (PataIsNoise([inside stringByAppendingPathComponent:@"x"])) break;
      if (flags[i] & kFSEventStreamEventFlagItemIsDir) { if (flags[i] & (kFSEventStreamEventFlagItemRenamed | kFSEventStreamEventFlagItemRemoved | kFSEventStreamEventFlagItemCreated)) news[@""] = @{ @"path": path, @"folder": @YES }; }
      else if (PataIsMarkdown(path)) news[path] = @{ @"path": [_roots[root] stringByAppendingString:inside], @"folder": @NO };
      break;
    }
  }
  if (news.count && _ready) [self tell:@"disk" with:news.allValues];
}

#pragma mark The menu bar

- (void)run:(NSMenuItem *)item { [self tell:@"command" with:item.representedObject]; }
static NSMenuItem *Item(NSMenu *menu, NSString *title, NSString *key, NSEventModifierFlags keys, NSString *command) {
  NSMenuItem *item = [menu addItemWithTitle:title action:@selector(run:) keyEquivalent:key];
  item.keyEquivalentModifierMask = keys;
  item.representedObject = command;
  return item;
}
static NSMenu *Submenu(NSMenu *bar, NSString *title) {
  NSMenu *menu = [[NSMenu alloc] initWithTitle:title];
  [bar addItemWithTitle:title action:NULL keyEquivalent:@""].submenu = menu;
  return menu;
}
- (NSMenu *)menu {
  const NSEventModifierFlags cmd = NSEventModifierFlagCommand, shift = cmd | NSEventModifierFlagShift, alt = cmd | NSEventModifierFlagOption, ctrl = NSEventModifierFlagControl;
  NSString *up = [NSString stringWithFormat:@"%C", (unichar)NSUpArrowFunctionKey], *down = [NSString stringWithFormat:@"%C", (unichar)NSDownArrowFunctionKey];
  NSMenu *bar = [[NSMenu alloc] init];

  NSMenu *pata = Submenu(bar, @"Pata");
  [pata addItemWithTitle:@"About Pata" action:@selector(orderFrontStandardAboutPanel:) keyEquivalent:@""];
  [pata addItem:NSMenuItem.separatorItem];
  Item(pata, @"Text and Colours…", @",", cmd, @"settings");
  Item(pata, @"Open .md Files with Pata…", @"", 0, @"default");
  [pata addItem:NSMenuItem.separatorItem];
  NSMenu *services = Submenu(pata, @"Services");
  NSApp.servicesMenu = services;
  [pata addItem:NSMenuItem.separatorItem];
  [pata addItemWithTitle:@"Hide Pata" action:@selector(hide:) keyEquivalent:@"h"];
  [pata addItemWithTitle:@"Hide Others" action:@selector(hideOtherApplications:) keyEquivalent:@"h"].keyEquivalentModifierMask = alt;
  [pata addItemWithTitle:@"Show All" action:@selector(unhideAllApplications:) keyEquivalent:@""];
  [pata addItem:NSMenuItem.separatorItem];
  [pata addItemWithTitle:@"Quit Pata" action:@selector(terminate:) keyEquivalent:@"q"];

  NSMenu *file = Submenu(bar, @"File");
  Item(file, @"Open File…", @"o", cmd, @"open");
  Item(file, @"Add Folder…", @"o", shift, @"openFolder");
  Item(file, @"Quick Open…", @"p", cmd, @"quick");
  [file addItem:NSMenuItem.separatorItem];
  Item(file, @"Close Tab", @"w", cmd, @"closeTab");
  Item(file, @"Reopen Closed Tab", @"t", shift, @"reopenTab");
  [file addItem:NSMenuItem.separatorItem];
  Item(file, @"Edit in Another App", @"e", cmd, @"edit");
  Item(file, @"Show in Finder", @"r", alt, @"reveal");
  Item(file, @"Save as HTML…", @"s", shift, @"saveHTML");
  Item(file, @"Print or Save as PDF…", @"p", alt, @"print");

  // The unseen character keeps macOS from adding AutoFill and dictation to this menu, which a reader has no use for.
  NSMenu *edit = Submenu(bar, @"Edit\u200B");
  [edit addItemWithTitle:@"Undo" action:@selector(undo:) keyEquivalent:@"z"];
  [edit addItemWithTitle:@"Redo" action:@selector(redo:) keyEquivalent:@"Z"];
  [edit addItem:NSMenuItem.separatorItem];
  [edit addItemWithTitle:@"Cut" action:@selector(cut:) keyEquivalent:@"x"];
  [edit addItemWithTitle:@"Copy" action:@selector(copy:) keyEquivalent:@"c"];
  [edit addItemWithTitle:@"Paste" action:@selector(paste:) keyEquivalent:@"v"];
  [edit addItemWithTitle:@"Select All" action:@selector(selectAll:) keyEquivalent:@"a"];
  Item(edit, @"Copy File Path", @"c", alt, @"copyPath");
  Item(edit, @"Copy the File’s Markdown", @"", 0, @"copyMarkdown");
  [edit addItem:NSMenuItem.separatorItem];
  Item(edit, @"Find on This Page", @"f", cmd, @"find");
  Item(edit, @"Find Next", @"g", cmd, @"findNext");
  Item(edit, @"Find Previous", @"g", shift, @"findPrev");
  Item(edit, @"Search All Files", @"f", shift, @"searchFiles");

  NSMenu *view = Submenu(bar, @"View");
  Item(view, @"Bigger Text", @"+", cmd, @"bigger");
  NSMenuItem *twin = Item(view, @"Bigger Text", @"=", cmd, @"bigger"); // the same key without Shift
  twin.hidden = YES;
  twin.allowsKeyEquivalentWhenHidden = YES;
  Item(view, @"Smaller Text", @"-", cmd, @"smaller");
  Item(view, @"Normal Text Size", @"0", cmd, @"actual");
  [view addItem:NSMenuItem.separatorItem];
  Item(view, @"Files", @"\\", cmd, @"rail");
  Item(view, @"Contents and Highlights", @"\\", alt, @"side");
  Item(view, @"Just the Page", @"d", shift, @"justPage");
  [view addItem:NSMenuItem.separatorItem];
  Item(view, @"Fold Every Section", @"", 0, @"fold");
  Item(view, @"Unfold Every Section", @"", 0, @"unfold");
  Item(view, @"Markdown Source", @"u", cmd, @"source");
  Item(view, @"Read Aloud", @"l", shift, @"speak");
  [view addItem:NSMenuItem.separatorItem];
  Item(view, @"All Commands…", @"p", shift, @"commands");
  [view addItemWithTitle:@"Enter Full Screen" action:@selector(toggleFullScreen:) keyEquivalent:@"f"].keyEquivalentModifierMask = cmd | ctrl;

  NSMenu *go = Submenu(bar, @"Go");
  Item(go, @"Back", @"[", cmd, @"back");
  Item(go, @"Forward", @"]", cmd, @"forward");
  Item(go, @"Next Tab", @"\t", ctrl, @"nextTab");
  Item(go, @"Previous Tab", @"\t", ctrl | NSEventModifierFlagShift, @"prevTab");
  [go addItem:NSMenuItem.separatorItem];
  Item(go, @"Next Change", down, alt, @"nextChange");
  Item(go, @"Previous Change", up, alt, @"prevChange");
  Item(go, @"Mark as Read", @"u", shift, @"markRead");
  Item(go, @"Follow Edits as They Are Made", @"j", shift, @"follow");
  Item(go, @"Compare with Another File…", @"", 0, @"compareFile");
  [go addItem:NSMenuItem.separatorItem];
  Item(go, @"Which Files Link Here", @"", 0, @"linked");

  NSMenu *window = Submenu(bar, @"Window");
  [window addItemWithTitle:@"Minimize" action:@selector(performMiniaturize:) keyEquivalent:@"m"];
  [window addItemWithTitle:@"Zoom" action:@selector(performZoom:) keyEquivalent:@""];
  NSApp.windowsMenu = window;
  NSMenu *help = Submenu(bar, @"Help");
  Item(help, @"What Pata Can Do", @"", 0, @"welcome");
  NSApp.helpMenu = help;
  return bar;
}
@end

int main(int argc, const char *argv[]) {
  @autoreleasepool {
    // Pata has no passwords or addresses to fill in, so macOS need not start its AutoFill helper (14 MB) for the search box.
    [NSUserDefaults.standardUserDefaults registerDefaults:@{ @"NSAutoFillHeuristicControllerEnabled": @NO }];
    NSApplication *application = NSApplication.sharedApplication;
    static PataApp *app; // NSApplication does not keep its delegate
    app = [[PataApp alloc] init];
    application.delegate = app;
    [application setActivationPolicy:NSApplicationActivationPolicyRegular];
    [application run];
  }
  return 0;
}
