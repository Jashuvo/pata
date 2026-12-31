#import <Foundation/Foundation.h>
@interface UTType : NSObject
+ (instancetype)typeWithIdentifier:(NSString *)identifier;
+ (instancetype)typeWithFilenameExtension:(NSString *)filenameExtension;
@end
extern UTType *const UTTypePlainText;
extern UTType *const UTTypeHTML;
