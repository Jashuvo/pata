// The parts of Quick Look that mac/preview uses, written from Apple's documentation.
#import <Cocoa/Cocoa.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
typedef NSSize CGSize;
#define CGSizeMake(w, h) NSMakeSize(w, h)
@interface QLPreviewReply : NSObject
@property (nonatomic) NSStringEncoding stringEncoding;
@property (copy, nonatomic) NSString *title;
- (instancetype)initWithDataOfContentType:(UTType *)contentType contentSize:(CGSize)contentSize dataCreationBlock:(NSData *(^)(QLPreviewReply *reply, NSError **error))dataCreationBlock;
@end
@interface QLFilePreviewRequest : NSObject
@property (nonatomic, readonly) NSURL *fileURL;
@end
@protocol QLPreviewingController <NSObject>
@optional
- (void)providePreviewForFileRequest:(QLFilePreviewRequest *)request completionHandler:(void (^)(QLPreviewReply *reply, NSError *error))handler;
@end
@interface QLPreviewProvider : NSObject
@end
