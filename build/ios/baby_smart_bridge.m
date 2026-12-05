// iOS system speech (SFSpeechRecognizer) + Vision OCR bridge for Smart Record.
// Mirrors Android BabySmartBridge: window.babySmart + CustomEvent('baby-smart').
#import <Foundation/Foundation.h>
#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>
#import <Speech/Speech.h>
#import <AVFoundation/AVFoundation.h>
#import <Vision/Vision.h>
#import <objc/runtime.h>

static const void *kBabySmartBridgeKey = &kBabySmartBridgeKey;
static const void *kBabySmartInstalledKey = &kBabySmartInstalledKey;

static IMP BabySmartOrigDidFinish = NULL;
static IMP BabySmartOrigViewDidAppear = NULL;

@interface BabySmartWeakHandler : NSObject <WKScriptMessageHandler>
@property (nonatomic, weak) id<WKScriptMessageHandler> target;
@end
@implementation BabySmartWeakHandler
- (void)userContentController:(WKUserContentController *)userContentController
      didReceiveScriptMessage:(WKScriptMessage *)message {
    id<WKScriptMessageHandler> t = self.target;
    if (t) [t userContentController:userContentController didReceiveScriptMessage:message];
}
@end

@interface BabySmartBridge : NSObject <WKScriptMessageHandler, SFSpeechRecognizerDelegate>
@property (nonatomic, weak) WKWebView *webView;
@property (nonatomic, strong) SFSpeechRecognizer *speechRecognizer;
@property (nonatomic, strong) SFSpeechAudioBufferRecognitionRequest *speechRequest;
@property (nonatomic, strong) SFSpeechRecognitionTask *speechTask;
@property (nonatomic, strong) AVAudioEngine *audioEngine;
@property (nonatomic, assign) BOOL listening;
@property (nonatomic, assign) BOOL usingNetworkSpeech;
@property (nonatomic, copy) NSString *lastPartial;
@end

@implementation BabySmartBridge

- (instancetype)init {
    self = [super init];
    if (self) {
        _speechRecognizer = [[SFSpeechRecognizer alloc] initWithLocale:[NSLocale localeWithLocaleIdentifier:@"zh-CN"]];
        if (!_speechRecognizer) {
            _speechRecognizer = [[SFSpeechRecognizer alloc] initWithLocale:[NSLocale localeWithLocaleIdentifier:@"zh_CN"]];
        }
        _speechRecognizer.delegate = self;
        _audioEngine = [[AVAudioEngine alloc] init];
        _lastPartial = @"";
    }
    return self;
}

- (BOOL)speechAvailable {
    return self.speechRecognizer != nil && self.speechRecognizer.isAvailable;
}

- (BOOL)speechOnDevice {
    if (!self.speechRecognizer) return NO;
    if (@available(iOS 13.0, *)) {
        return self.speechRecognizer.supportsOnDeviceRecognition;
    }
    return NO;
}

- (NSString *)capabilitiesJSON {
    BOOL speech = [self speechAvailable];
    BOOL onDevice = speech && [self speechOnDevice];
    return [NSString stringWithFormat:
            @"{\"speech\":%@,\"ocr\":true,\"offlineParse\":true,\"speechOnDevice\":%@,\"platform\":\"ios\"}",
            speech ? @"true" : @"false",
            onDevice ? @"true" : @"false"];
}

- (void)emitType:(NSString *)type text:(NSString *)text message:(NSString *)message {
    WKWebView *wv = self.webView;
    if (!wv) return;
    NSMutableDictionary *o = [NSMutableDictionary dictionary];
    o[@"type"] = type ?: @"error";
    o[@"text"] = text ?: @"";
    o[@"message"] = message ?: @"";
    NSError *err = nil;
    NSData *data = [NSJSONSerialization dataWithJSONObject:o options:0 error:&err];
    if (!data || err) return;
    NSString *json = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
    NSString *js = [NSString stringWithFormat:
                    @"window.dispatchEvent(new CustomEvent('baby-smart',{detail:%@}))", json];
    dispatch_async(dispatch_get_main_queue(), ^{
        [wv evaluateJavaScript:js completionHandler:nil];
    });
}

- (void)installIntoWebView:(WKWebView *)webView {
    if (![webView isKindOfClass:[WKWebView class]]) return;
    self.webView = webView;
    WKUserContentController *ucc = webView.configuration.userContentController;
    NSNumber *installed = objc_getAssociatedObject(webView, kBabySmartInstalledKey);
    if (![installed boolValue]) {
        BabySmartWeakHandler *weakHandler = [BabySmartWeakHandler new];
        weakHandler.target = self;
        [ucc addScriptMessageHandler:weakHandler name:@"babySmart"];
        objc_setAssociatedObject(webView, kBabySmartInstalledKey, @YES, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
    }
    [self injectJSObject];
}

- (void)injectJSObject {
    WKWebView *wv = self.webView;
    if (!wv) return;
    NSString *caps = [self capabilitiesJSON];
    // Sync-shaped API matching Android JavascriptInterface; native work via messageHandlers.
    NSString *js = [NSString stringWithFormat:
        @"(function(){"
        "if(window.__babySmartNative){window.babySmart.capabilities=function(){return %@;};return;}"
        "window.__babySmartNative=true;"
        "function post(payload){"
        "try{window.webkit.messageHandlers.babySmart.postMessage(payload);}catch(e){}"
        "}"
        "window.babySmart={"
        "capabilities:function(){return %@;},"
        "requestMic:function(){post({method:'requestMic'});return JSON.stringify({ok:true});},"
        "startSpeech:function(){post({method:'startSpeech'});return JSON.stringify({ok:true});},"
        "stopSpeech:function(){post({method:'stopSpeech'});return JSON.stringify({ok:true});},"
        "ocrBase64:function(b64){post({method:'ocrBase64',b64:String(b64||'')});return JSON.stringify({ok:true,async:true});}"
        "};"
        "})();", caps, caps];
    dispatch_async(dispatch_get_main_queue(), ^{
        [wv evaluateJavaScript:js completionHandler:nil];
    });
}

- (void)userContentController:(WKUserContentController *)userContentController
      didReceiveScriptMessage:(WKScriptMessage *)message {
    id body = message.body;
    NSString *method = nil;
    NSString *b64 = nil;
    if ([body isKindOfClass:[NSDictionary class]]) {
        NSDictionary *d = (NSDictionary *)body;
        method = [NSString stringWithFormat:@"%@", d[@"method"] ?: @""];
        id raw = d[@"b64"];
        if ([raw isKindOfClass:[NSString class]]) b64 = (NSString *)raw;
    } else if ([body isKindOfClass:[NSString class]]) {
        method = (NSString *)body;
    }
    if ([method isEqualToString:@"requestMic"]) {
        [self requestMic];
    } else if ([method isEqualToString:@"startSpeech"]) {
        [self startSpeech];
    } else if ([method isEqualToString:@"stopSpeech"]) {
        [self stopSpeech];
    } else if ([method isEqualToString:@"ocrBase64"]) {
        [self ocrBase64:b64 ?: @""];
    }
}

#pragma mark - Mic / Speech

- (void)requestMic {
    AVAudioSessionRecordPermission mic = [[AVAudioSession sharedInstance] recordPermission];
    if (mic == AVAudioSessionRecordPermissionDenied) {
        [self emitType:@"denied" text:@"" message:@"没有麦克风权限。请在系统设置里允许，才能用语音记录。"];
        return;
    }
    if (mic == AVAudioSessionRecordPermissionUndetermined) {
        [[AVAudioSession sharedInstance] requestRecordPermission:^(BOOL granted) {
            if (!granted) {
                [self emitType:@"denied" text:@"" message:@"没有麦克风权限。请在系统设置里允许，才能用语音记录。语音记录本身不会把内容送到我们的云端。"];
            }
        }];
        return;
    }
    SFSpeechRecognizerAuthorizationStatus st = [SFSpeechRecognizer authorizationStatus];
    if (st == SFSpeechRecognizerAuthorizationStatusDenied ||
        st == SFSpeechRecognizerAuthorizationStatusRestricted) {
        [self emitType:@"denied" text:@"" message:@"没有语音识别权限。请在系统设置里允许「语音识别」，才能用语音记录。"];
        return;
    }
    if (st == SFSpeechRecognizerAuthorizationStatusNotDetermined) {
        [SFSpeechRecognizer requestAuthorization:^(SFSpeechRecognizerAuthorizationStatus status) {
            if (status != SFSpeechRecognizerAuthorizationStatusAuthorized) {
                [self emitType:@"denied" text:@"" message:@"没有语音识别权限。请在系统设置里允许「语音识别」，才能用语音记录。"];
            }
        }];
    }
}

- (void)startSpeech {
    dispatch_async(dispatch_get_main_queue(), ^{
        [self startSpeechOnMain];
    });
}

- (void)startSpeechOnMain {
    [self stopSpeechOnMain];

    if (![self speechAvailable]) {
        [self emitType:@"error" text:@"" message:@"这台设备没有可用的系统语音识别。请改用粘贴或截图。"];
        return;
    }

    AVAudioSessionRecordPermission mic = [[AVAudioSession sharedInstance] recordPermission];
    if (mic == AVAudioSessionRecordPermissionDenied) {
        [self emitType:@"denied" text:@"" message:@"没有麦克风权限。请在系统设置里允许，才能用语音记录。"];
        return;
    }
    if (mic == AVAudioSessionRecordPermissionUndetermined) {
        [[AVAudioSession sharedInstance] requestRecordPermission:^(BOOL granted) {
            if (!granted) {
                [self emitType:@"denied" text:@"" message:@"没有麦克风权限。请在系统设置里允许，才能用语音记录。"];
                return;
            }
            dispatch_async(dispatch_get_main_queue(), ^{ [self startSpeechOnMain]; });
        }];
        return;
    }

    SFSpeechRecognizerAuthorizationStatus st = [SFSpeechRecognizer authorizationStatus];
    if (st == SFSpeechRecognizerAuthorizationStatusDenied ||
        st == SFSpeechRecognizerAuthorizationStatusRestricted) {
        [self emitType:@"denied" text:@"" message:@"没有语音识别权限。请在系统设置里允许「语音识别」，才能用语音记录。"];
        return;
    }
    if (st == SFSpeechRecognizerAuthorizationStatusNotDetermined) {
        [SFSpeechRecognizer requestAuthorization:^(SFSpeechRecognizerAuthorizationStatus status) {
            dispatch_async(dispatch_get_main_queue(), ^{
                if (status != SFSpeechRecognizerAuthorizationStatusAuthorized) {
                    [self emitType:@"denied" text:@"" message:@"没有语音识别权限。请在系统设置里允许「语音识别」，才能用语音记录。"];
                    return;
                }
                [self startSpeechOnMain];
            });
        }];
        return;
    }

    NSError *audioErr = nil;
    AVAudioSession *session = [AVAudioSession sharedInstance];
    [session setCategory:AVAudioSessionCategoryRecord
                    mode:AVAudioSessionModeMeasurement
                 options:AVAudioSessionCategoryOptionDuckOthers
                   error:&audioErr];
    if (audioErr) {
        [self emitType:@"error" text:@"" message:@"无法打开麦克风，请检查权限或改用粘贴。"];
        return;
    }
    [session setActive:YES withOptions:AVAudioSessionSetActiveOptionNotifyOthersOnDeactivation error:&audioErr];

    self.speechRequest = [[SFSpeechAudioBufferRecognitionRequest alloc] init];
    self.speechRequest.shouldReportPartialResults = YES;
    if (@available(iOS 13.0, *)) {
        if ([self speechOnDevice]) {
            self.speechRequest.requiresOnDeviceRecognition = YES;
            self.usingNetworkSpeech = NO;
        } else {
            self.speechRequest.requiresOnDeviceRecognition = NO;
            self.usingNetworkSpeech = YES;
            [self emitType:@"notice" text:@"" message:@"此设备暂不支持离线中文语音，已改用系统联网识别。转写后的解析仍在本地完成，不会把记录送到我们的云端。也可以改用粘贴。"];
        }
    }

    AVAudioInputNode *input = self.audioEngine.inputNode;
    AVAudioFormat *format = [input outputFormatForBus:0];
    __weak typeof(self) weakSelf = self;
    [input removeTapOnBus:0];
    [input installTapOnBus:0 bufferSize:1024 format:format block:^(AVAudioPCMBuffer *buffer, AVAudioTime *when) {
        __strong typeof(weakSelf) self = weakSelf;
        if (!self || !self.speechRequest) return;
        [self.speechRequest appendAudioPCMBuffer:buffer];
    }];

    [self.audioEngine prepare];
    NSError *startErr = nil;
    if (![self.audioEngine startAndReturnError:&startErr]) {
        [self emitType:@"error" text:@"" message:@"无法启动语音识别，请再试或改用粘贴。"];
        [self stopSpeechOnMain];
        return;
    }

    self.listening = YES;
    self.lastPartial = @"";
    self.speechTask = [self.speechRecognizer recognitionTaskWithRequest:self.speechRequest
                                                          resultHandler:^(SFSpeechRecognitionResult *result, NSError *error) {
        __strong typeof(weakSelf) self = weakSelf;
        if (!self) return;
        if (error) {
            // Cancellation after stop is normal.
            if (([error.domain isEqualToString:@"kAFAssistantErrorDomain"] && (error.code == 216 || error.code == 301))
                || error.code == 216) {
                return;
            }
            if (!self.listening) return;
            self.listening = NO;
            NSString *msg = @"语音识别失败，请再试或改用粘贴。";
            if (self.usingNetworkSpeech) {
                msg = @"系统联网语音识别失败。也可改用粘贴；解析本身不会把记录送到我们的云端。";
            }
            if (error.localizedDescription.length) {
                // Keep message user-facing / short.
                if ([error.localizedDescription containsString:@"network"] || error.code == 1700) {
                    msg = @"系统语音识别需要网络。解析仍在本地完成，不会把记录送到我们的云端。也可以改用粘贴。";
                }
            }
            [self emitType:@"error" text:@"" message:msg];
            dispatch_async(dispatch_get_main_queue(), ^{ [self stopSpeechOnMain]; });
            return;
        }
        if (!result) return;
        NSString *text = result.bestTranscription.formattedString ?: @"";
        text = [text stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
        if (result.isFinal) {
            self.listening = NO;
            [self emitType:@"final" text:text message:text.length ? @"" : @"没有听清，请再试一次或改用粘贴"];
            dispatch_async(dispatch_get_main_queue(), ^{ [self stopSpeechOnMain]; });
        } else if (text.length) {
            self.lastPartial = text;
            [self emitType:@"partial" text:text message:@""];
        }
    }];
}

- (void)stopSpeech {
    dispatch_async(dispatch_get_main_queue(), ^{
        NSString *partial = self.lastPartial ?: @"";
        BOOL wasListening = self.listening;
        [self stopSpeechOnMain];
        if (wasListening && partial.length) {
            [self emitType:@"final" text:partial message:@""];
        }
    });
}

- (void)stopSpeechOnMain {
    self.listening = NO;
    if (self.audioEngine.isRunning) {
        [self.audioEngine stop];
    }
    @try { [self.audioEngine.inputNode removeTapOnBus:0]; } @catch (__unused NSException *e) {}
    [self.speechRequest endAudio];
    self.speechRequest = nil;
    [self.speechTask cancel];
    self.speechTask = nil;
    [[AVAudioSession sharedInstance] setActive:NO withOptions:AVAudioSessionSetActiveOptionNotifyOthersOnDeactivation error:nil];
}

- (void)speechRecognizer:(SFSpeechRecognizer *)speechRecognizer availabilityDidChange:(BOOL)available {
    [self injectJSObject];
}

#pragma mark - OCR

- (void)ocrBase64:(NSString *)b64 {
    if (b64.length == 0) {
        [self emitType:@"ocr" text:@"" message:@"无法读取这张图片，请换一张或手动粘贴文字。"];
        return;
    }
    NSRange r = [b64 rangeOfString:@"base64,"];
    if (r.location != NSNotFound) {
        b64 = [b64 substringFromIndex:r.location + r.length];
    }
    NSData *data = [[NSData alloc] initWithBase64EncodedString:b64 options:NSDataBase64DecodingIgnoreUnknownCharacters];
    if (!data.length) {
        [self emitType:@"ocr" text:@"" message:@"无法读取这张图片，请换一张或手动粘贴文字。"];
        return;
    }
    UIImage *img = [UIImage imageWithData:data];
    if (!img || !img.CGImage) {
        [self emitType:@"ocr" text:@"" message:@"无法读取这张图片，请换一张或手动粘贴文字。"];
        return;
    }
    VNImageRequestHandler *handler = [[VNImageRequestHandler alloc] initWithCGImage:img.CGImage options:@{}];
    __weak typeof(self) weakSelf = self;
    VNRecognizeTextRequest *req = [[VNRecognizeTextRequest alloc] initWithCompletionHandler:^(VNRequest *request, NSError *error) {
        __strong typeof(weakSelf) self = weakSelf;
        if (!self) return;
        if (error) {
            [self emitType:@"ocr" text:@"" message:@"识别失败，请手动粘贴文字。"];
            return;
        }
        NSMutableArray<NSString *> *lines = [NSMutableArray array];
        for (VNRecognizedTextObservation *obs in request.results) {
            if (![obs isKindOfClass:[VNRecognizedTextObservation class]]) continue;
            VNRecognizedText *top = [obs topCandidates:1].firstObject;
            if (top.string.length) [lines addObject:top.string];
        }
        NSString *text = [[lines componentsJoinedByString:@"\n"]
                          stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
        if (text.length == 0) {
            [self emitType:@"ocr" text:@"" message:@"没有识别到文字，可以改一下或手动粘贴。"];
        } else {
            [self emitType:@"ocr" text:text message:@""];
        }
    }];
    req.recognitionLevel = VNRequestTextRecognitionLevelAccurate;
    req.usesLanguageCorrection = YES;
    // zh-Hans accurate OCR is on-device via Vision (iOS 13+). Prefer Hans, keep en fallback.
    req.recognitionLanguages = @[@"zh-Hans", @"en-US"];
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
        NSError *err = nil;
        BOOL ok = [handler performRequests:@[req] error:&err];
        if (!ok) {
            __strong typeof(weakSelf) self = weakSelf;
            [self emitType:@"ocr" text:@"" message:@"识别不可用，请手动粘贴文字。"];
        }
    });
}

- (void)releaseBridge {
    dispatch_async(dispatch_get_main_queue(), ^{ [self stopSpeechOnMain]; });
}

@end

static BabySmartBridge *BabySmartBridgeForVC(UIViewController *vc) {
    BabySmartBridge *b = objc_getAssociatedObject(vc, kBabySmartBridgeKey);
    if (!b) {
        b = [BabySmartBridge new];
        objc_setAssociatedObject(vc, kBabySmartBridgeKey, b, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
    }
    return b;
}

static void BabySmartEnsure(UIViewController *vc) {
    if (![vc isKindOfClass:[UIViewController class]]) return;
    WKWebView *wv = nil;
    @try { wv = [vc valueForKey:@"webView"]; } @catch (__unused NSException *e) {}
    if (![wv isKindOfClass:[WKWebView class]]) return;
    BabySmartBridge *bridge = BabySmartBridgeForVC(vc);
    [bridge installIntoWebView:wv];
}

static void BabySmart_didFinishNavigation(id self, SEL _cmd, WKWebView *webView, WKNavigation *navigation) {
    if (BabySmartOrigDidFinish) {
        ((void (*)(id, SEL, WKWebView *, WKNavigation *))BabySmartOrigDidFinish)(self, _cmd, webView, navigation);
    }
    if ([self isKindOfClass:[UIViewController class]]) {
        BabySmartEnsure((UIViewController *)self);
    }
}

static void BabySmart_viewDidAppear(UIViewController *self, SEL _cmd, BOOL animated) {
    if (BabySmartOrigViewDidAppear) {
        ((void (*)(id, SEL, BOOL))BabySmartOrigViewDidAppear)(self, _cmd, animated);
    }
    BabySmartEnsure(self);
}

static void BabySmartSwizzle(Class cls, SEL sel, IMP neu, IMP *origOut) {
    if (!cls || !sel || !neu || !origOut) return;
    Method m = class_getInstanceMethod(cls, sel);
    if (!m) return;
    *origOut = method_getImplementation(m);
    method_setImplementation(m, neu);
}

__attribute__((constructor))
static void BabyInstallSmartBridgeHooks(void) {
    Class cls = NSClassFromString(@"WailsViewController");
    if (!cls) return;
    // Chain after any prior swizzle by reading current IMP (safe_area may already be installed).
    BabySmartSwizzle(cls, @selector(webView:didFinishNavigation:), (IMP)BabySmart_didFinishNavigation, &BabySmartOrigDidFinish);
    BabySmartSwizzle(cls, @selector(viewDidAppear:), (IMP)BabySmart_viewDidAppear, &BabySmartOrigViewDidAppear);
}
