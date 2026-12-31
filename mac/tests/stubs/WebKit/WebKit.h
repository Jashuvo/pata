// The parts of WebKit's public interface that main.m uses, for type-checking on Linux only.
#import <Cocoa/Cocoa.h>
@class WKWebView, WKWebViewConfiguration, WKNavigationAction, WKFrameInfo, WKScriptMessage, WKUserContentController, WKWindowFeatures;
@protocol WKURLSchemeTask <NSObject>
@property (nonatomic, readonly, copy) NSURLRequest *request;
- (void)didReceiveResponse:(NSURLResponse *)response;
- (void)didReceiveData:(NSData *)data;
- (void)didFinish;
- (void)didFailWithError:(NSError *)error;
@end
@protocol WKURLSchemeHandler <NSObject>
- (void)webView:(WKWebView *)webView startURLSchemeTask:(id<WKURLSchemeTask>)urlSchemeTask;
- (void)webView:(WKWebView *)webView stopURLSchemeTask:(id<WKURLSchemeTask>)urlSchemeTask;
@end
@protocol WKScriptMessageHandlerWithReply <NSObject>
- (void)userContentController:(WKUserContentController *)userContentController didReceiveScriptMessage:(WKScriptMessage *)message replyHandler:(void (^)(id reply, NSString *errorMessage))replyHandler;
@end
@interface WKContentWorld : NSObject
@property (class, nonatomic, readonly) WKContentWorld *pageWorld;
@end
@interface WKUserContentController : NSObject
- (void)addScriptMessageHandlerWithReply:(id<WKScriptMessageHandlerWithReply>)handler contentWorld:(WKContentWorld *)contentWorld name:(NSString *)name;
@end
@interface WKWebsiteDataStore : NSObject
@property (class, nonatomic, readonly) WKWebsiteDataStore *nonPersistentDataStore;
@end
@interface WKWebViewConfiguration : NSObject
@property (nonatomic, strong) WKWebsiteDataStore *websiteDataStore;
@property (nonatomic, strong) WKUserContentController *userContentController;
- (void)setURLSchemeHandler:(id<WKURLSchemeHandler>)urlSchemeHandler forURLScheme:(NSString *)urlScheme;
@end
@interface WKSecurityOrigin : NSObject
@property (nonatomic, readonly, copy) NSString *protocol;
@property (nonatomic, readonly, copy) NSString *host;
@end
@interface WKFrameInfo : NSObject
@property (nonatomic, readonly, getter=isMainFrame) BOOL mainFrame;
@property (nonatomic, readonly) WKSecurityOrigin *securityOrigin;
@end
@interface WKScriptMessage : NSObject
@property (nonatomic, readonly, copy) id body;
@property (nonatomic, readonly, copy) WKFrameInfo *frameInfo;
@end
typedef NS_ENUM(NSInteger, WKNavigationType) { WKNavigationTypeLinkActivated, WKNavigationTypeOther = -1 };
typedef NS_ENUM(NSInteger, WKNavigationActionPolicy) { WKNavigationActionPolicyCancel, WKNavigationActionPolicyAllow };
@interface WKNavigationAction : NSObject
@property (nonatomic, readonly, copy) WKFrameInfo *targetFrame;
@property (nonatomic, readonly) WKNavigationType navigationType;
@property (nonatomic, readonly, copy) NSURLRequest *request;
@end
@interface WKNavigation : NSObject
@end
@interface WKWindowFeatures : NSObject
@end
@protocol WKNavigationDelegate <NSObject>
@optional
- (void)webView:(WKWebView *)webView decidePolicyForNavigationAction:(WKNavigationAction *)navigationAction decisionHandler:(void (^)(WKNavigationActionPolicy))decisionHandler;
- (void)webViewWebContentProcessDidTerminate:(WKWebView *)webView;
@end
@protocol WKUIDelegate <NSObject>
@optional
- (WKWebView *)webView:(WKWebView *)webView createWebViewWithConfiguration:(WKWebViewConfiguration *)configuration forNavigationAction:(WKNavigationAction *)navigationAction windowFeatures:(WKWindowFeatures *)windowFeatures;
@end
@interface WKWebView : NSView
@property (nonatomic, weak) id<WKNavigationDelegate> navigationDelegate;
@property (nonatomic, weak) id<WKUIDelegate> UIDelegate;
@property (nonatomic) BOOL allowsLinkPreview;
@property (nonatomic, getter=isInspectable) BOOL inspectable;
@property (nonatomic, copy) NSColor *underPageBackgroundColor;
- (instancetype)initWithFrame:(NSRect)frame configuration:(WKWebViewConfiguration *)configuration;
- (WKNavigation *)loadRequest:(NSURLRequest *)request;
- (WKNavigation *)reload;
- (void)evaluateJavaScript:(NSString *)javaScriptString completionHandler:(void (^)(id, NSError *error))completionHandler;
- (void)callAsyncJavaScript:(NSString *)functionBody arguments:(NSDictionary<NSString *, id> *)arguments inFrame:(WKFrameInfo *)frame inContentWorld:(WKContentWorld *)contentWorld completionHandler:(void (^)(id, NSError *error))completionHandler;
- (NSPrintOperation *)printOperationWithPrintInfo:(NSPrintInfo *)printInfo;
@end
