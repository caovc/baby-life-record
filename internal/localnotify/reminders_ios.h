#pragma once
#ifdef __cplusplus
extern "C" {
#endif
void BabyRemindRequestAuth(void);
int BabyRemindAuthStatus(void);
void BabyRemindCancelAll(void);
void BabyRemindAdd(const char *identifier, const char *title, const char *body, long long atUnix);
#ifdef __cplusplus
}
#endif
