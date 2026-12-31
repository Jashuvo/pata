// The parts of JavaScriptCore that mac/preview uses, written from Apple's documentation.
#import <Foundation/Foundation.h>
@class JSValue;
@interface JSContext : NSObject
+ (JSContext *)currentContext;
- (JSValue *)evaluateScript:(NSString *)script;
- (JSValue *)objectForKeyedSubscript:(id)key;
- (void)setObject:(id)object forKeyedSubscript:(NSObject<NSCopying> *)key;
@end
@interface JSValue : NSObject
@property (readonly) BOOL isString;
- (NSString *)toString;
- (JSValue *)callWithArguments:(NSArray *)arguments;
@end
