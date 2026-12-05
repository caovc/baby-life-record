// Edge-to-edge WebView + CSS safe-area injection for Wails iOS.
// Wails defaults to laying out WKWebView inside UIKit safeAreaInsets, which
// leaves a blank strip below the HTML tab bar. We want the tab bar background
// to paint to the physical bottom; icons/labels pad via --sab in CSS.
#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>
#import <objc/runtime.h>

@interface BabyWailsVC : UIViewController
@property (nonatomic, strong) WKWebView *webView;
@property (nonatomic, strong) UITabBar *tabBar;
@end

static IMP BabyOrigLayout = NULL;
static IMP BabyOrigSafeArea = NULL;
static IMP BabyOrigDidFinish = NULL;

static void BabyInjectSafeAreaCSS(UIViewController *vc) {
    WKWebView *wv = nil;
    @try { wv = [vc valueForKey:@"webView"]; } @catch (__unused NSException *e) {}
    if (![wv isKindOfClass:[WKWebView class]]) return;

    UIEdgeInsets s = UIEdgeInsetsZero;
    if (@available(iOS 11.0, *)) {
        s = vc.view.safeAreaInsets;
    }
    // Points already match CSS px for WKWebView (content scale handled by viewport).
    NSString *js = [NSString stringWithFormat:
        @"(function(){var r=document.documentElement;"
        "r.style.setProperty('--sat','%.2fpx');"
        "r.style.setProperty('--sab','%.2fpx');"
        "r.style.setProperty('--sal','%.2fpx');"
        "r.style.setProperty('--sar','%.2fpx');"
        "r.setAttribute('data-safe-area','ios-native');"
        "try{window.dispatchEvent(new CustomEvent('baby-safe-area',{detail:{top:%.2f,bottom:%.2f,left:%.2f,right:%.2f,source:'ios'}}));}catch(e){}"
        "})();",
        (double)s.top, (double)s.bottom, (double)s.left, (double)s.right,
        (double)s.top, (double)s.bottom, (double)s.left, (double)s.right];
    [wv evaluateJavaScript:js completionHandler:nil];
}

static void BabyForceEdgeToEdge(UIViewController *vc) {
    WKWebView *wv = nil;
    UITabBar *tb = nil;
    @try { wv = [vc valueForKey:@"webView"]; } @catch (__unused NSException *e) {}
    @try { tb = [vc valueForKey:@"tabBar"]; } @catch (__unused NSException *e) {}
    if (![wv isKindOfClass:[WKWebView class]]) return;

    // Keep Wails native UITabBar path alone (this app uses an HTML tab bar).
    if (tb && !tb.hidden) return;

    wv.frame = vc.view.bounds;
    if (@available(iOS 11.0, *)) {
        wv.scrollView.contentInsetAdjustmentBehavior = UIScrollViewContentInsetAdjustmentNever;
    }
    BabyInjectSafeAreaCSS(vc);
}

static void Baby_viewDidLayoutSubviews(UIViewController *self, SEL _cmd) {
    if (BabyOrigLayout) {
        ((void (*)(id, SEL))BabyOrigLayout)(self, _cmd);
    }
    BabyForceEdgeToEdge(self);
}

static void Baby_viewSafeAreaInsetsDidChange(UIViewController *self, SEL _cmd) {
    if (BabyOrigSafeArea) {
        ((void (*)(id, SEL))BabyOrigSafeArea)(self, _cmd);
    }
    BabyForceEdgeToEdge(self);
}

static void Baby_didFinishNavigation(id self, SEL _cmd, WKWebView *webView, WKNavigation *navigation) {
    if (BabyOrigDidFinish) {
        ((void (*)(id, SEL, WKWebView *, WKNavigation *))BabyOrigDidFinish)(self, _cmd, webView, navigation);
    }
    if ([self isKindOfClass:[UIViewController class]]) {
        BabyInjectSafeAreaCSS((UIViewController *)self);
    }
}

static void BabySwizzle(Class cls, SEL sel, IMP neu, IMP *origOut) {
    if (!cls || !sel || !neu) return;
    Method m = class_getInstanceMethod(cls, sel);
    if (!m) return;
    *origOut = method_getImplementation(m);
    method_setImplementation(m, neu);
}

__attribute__((constructor))
static void BabyInstallSafeAreaHooks(void) {
    Class cls = NSClassFromString(@"WailsViewController");
    if (!cls) return;
    BabySwizzle(cls, @selector(viewDidLayoutSubviews), (IMP)Baby_viewDidLayoutSubviews, &BabyOrigLayout);
    BabySwizzle(cls, @selector(viewSafeAreaInsetsDidChange), (IMP)Baby_viewSafeAreaInsetsDidChange, &BabyOrigSafeArea);
    BabySwizzle(cls, @selector(webView:didFinishNavigation:), (IMP)Baby_didFinishNavigation, &BabyOrigDidFinish);
}
