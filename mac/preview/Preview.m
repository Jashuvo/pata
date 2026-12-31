// The preview Finder shows when you press the space bar on a Markdown file. macOS starts it when it is needed and
// ends it again. It is sandboxed: it can read the one file it is asked about, and has no network and no other files.
#import <Cocoa/Cocoa.h>
#import <JavaScriptCore/JavaScriptCore.h>
#import <Quartz/Quartz.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
#import "../Files.h"

@interface PataPreview : QLPreviewProvider <QLPreviewingController>
@end

@implementation PataPreview
/// Runs one of the scripts inside this extension.
+ (void)run:(NSString *)name in:(JSContext *)js {
  NSString *path = [[NSBundle bundleForClass:self] pathForResource:name ofType:@"js"];
  NSString *source = path ? [NSString stringWithContentsOfFile:path encoding:NSUTF8StringEncoding error:NULL] : nil;
  if (source) [js evaluateScript:source];
}
+ (NSString *)pageFor:(NSString *)text named:(NSString *)name {
  JSContext *js = [[JSContext alloc] init];
  js[@"pataLoad"] = ^(NSString *part) { if ([part isEqualToString:@"maths"]) [PataPreview run:@"maths" in:[JSContext currentContext]]; };
  [self run:@"preview" in:js];
  JSValue *page = [js[@"pataPreview"] callWithArguments:@[text, name]];
  return page.isString ? page.toString : nil;
}
- (void)providePreviewForFileRequest:(QLFilePreviewRequest *)request completionHandler:(void (^)(QLPreviewReply *, NSError *))handler {
  NSURL *file = request.fileURL;
  QLPreviewReply *reply = [[QLPreviewReply alloc] initWithDataOfContentType:UTTypeHTML contentSize:CGSizeMake(840, 1000) dataCreationBlock:^NSData *(QLPreviewReply *mine, NSError **error) {
    NSString *why = nil, *path = file.path;
    NSString *text = path ? PataRead(path, &why)[@"text"] : nil;
    NSString *page = text ? [PataPreview pageFor:text named:path.lastPathComponent] : nil;
    if (!page && error) *error = [NSError errorWithDomain:NSCocoaErrorDomain code:NSFileReadCorruptFileError userInfo:nil];
    return [page dataUsingEncoding:NSUTF8StringEncoding];
  }];
  reply.stringEncoding = NSUTF8StringEncoding;
  handler(reply, nil);
}
@end
