#import "reminders_ios.h"
#import <Foundation/Foundation.h>
#import <UserNotifications/UserNotifications.h>
#import <UIKit/UIKit.h>

@interface BabyRemindCenterDelegate : NSObject <UNUserNotificationCenterDelegate>
@end

@implementation BabyRemindCenterDelegate
- (void)userNotificationCenter:(UNUserNotificationCenter *)center
       willPresentNotification:(UNNotification *)notification
         withCompletionHandler:(void (^)(UNNotificationPresentationOptions))completionHandler {
    if (@available(iOS 14.0, *)) {
        completionHandler(UNNotificationPresentationOptionBanner | UNNotificationPresentationOptionSound | UNNotificationPresentationOptionList);
    } else {
        completionHandler(UNNotificationPresentationOptionAlert | UNNotificationPresentationOptionSound);
    }
}
@end

static BabyRemindCenterDelegate *gDelegate = nil;

static void BabyRemindEnsureDelegate(void) {
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        gDelegate = [BabyRemindCenterDelegate new];
        [UNUserNotificationCenter currentNotificationCenter].delegate = gDelegate;
    });
}

void BabyRemindRequestAuth(void) {
    BabyRemindEnsureDelegate();
    UNAuthorizationOptions opts = UNAuthorizationOptionAlert | UNAuthorizationOptionSound | UNAuthorizationOptionBadge;
    [[UNUserNotificationCenter currentNotificationCenter]
        requestAuthorizationWithOptions:opts
                      completionHandler:^(BOOL granted, NSError *error) {
                          (void)granted;
                          (void)error;
                      }];
}

int BabyRemindAuthStatus(void) {
    __block int status = 0; // 0 unknown, 1 granted, 2 denied
    dispatch_semaphore_t sema = dispatch_semaphore_create(0);
    [[UNUserNotificationCenter currentNotificationCenter]
        getNotificationSettingsWithCompletionHandler:^(UNNotificationSettings *settings) {
            if (settings.authorizationStatus == UNAuthorizationStatusAuthorized ||
                settings.authorizationStatus == UNAuthorizationStatusProvisional) {
                status = 1;
            } else if (settings.authorizationStatus == UNAuthorizationStatusDenied) {
                status = 2;
            }
            dispatch_semaphore_signal(sema);
        }];
    dispatch_semaphore_wait(sema, dispatch_time(DISPATCH_TIME_NOW, 2 * NSEC_PER_SEC));
    return status;
}

void BabyRemindCancelAll(void) {
    UNUserNotificationCenter *c = [UNUserNotificationCenter currentNotificationCenter];
    [c removeAllPendingNotificationRequests];
}

void BabyRemindAdd(const char *identifier, const char *title, const char *body, long long atUnix) {
    if (!identifier || atUnix <= 0) return;
    BabyRemindEnsureDelegate();
    NSString *ident = [NSString stringWithUTF8String:identifier];
    NSString *ttl = title ? [NSString stringWithUTF8String:title] : @"宝宝提醒";
    NSString *bd = body ? [NSString stringWithUTF8String:body] : @"";
    NSDate *when = [NSDate dateWithTimeIntervalSince1970:(NSTimeInterval)atUnix];
    if ([when timeIntervalSinceNow] < 1) return;

    UNMutableNotificationContent *content = [UNMutableNotificationContent new];
    content.title = ttl;
    content.body = bd;
    content.sound = [UNNotificationSound defaultSound];

    NSCalendar *cal = [NSCalendar currentCalendar];
    NSDateComponents *parts = [cal components:(NSCalendarUnitYear | NSCalendarUnitMonth | NSCalendarUnitDay |
                                               NSCalendarUnitHour | NSCalendarUnitMinute | NSCalendarUnitSecond)
                                     fromDate:when];
    UNCalendarNotificationTrigger *trigger = [UNCalendarNotificationTrigger triggerWithDateMatchingComponents:parts repeats:NO];
    UNNotificationRequest *req = [UNNotificationRequest requestWithIdentifier:ident content:content trigger:trigger];
    [[UNUserNotificationCenter currentNotificationCenter] addNotificationRequest:req withCompletionHandler:^(NSError *error) {
        (void)error;
    }];
}
