# 宝宝生活记录 0.3.19

- versionName: **0.3.19**
- versionCode: **23**
- 包名: `com.babylife.record`
- 基线: `origin/main` @ `a170ede`（v0.3.18）
- 本环境**未**本地编译 APK / tipa；安装包统一等 GitHub Actions。
- 未打 tag、未建 GitHub Release。

## 改动

时间线点标题打开的弹出日历（`am-calendar` poppable，「选择日期」）底部增加与补填/智能记录一致的「回到今天」按钮。

- 点击后立即把时间线切到设备当地今天（`todayStr()` / `state.tlDay = 0`）并关闭日历，无需再点「查看这一天」。
- 当前已是今天时按钮禁用，避免多余操作。
- 放在日历 footer（与「查看这一天」并排），避开弹出层右上角关闭按钮。

不回退 0.3.18 的类型表单、补填默认查看日、图表跳时间线，以及此前安全区、语音、坚果云同步、同日疑似重复、时间线铺到 tab 栏等能力。

## 版本入口

| 位置 | 值 |
| --- | --- |
| `build/android/app/build.gradle` | versionCode **23**，versionName **0.3.19** |
| `build/config.yml` | 0.3.19 |
| `build/ios/Info.plist` / `Info.dev.plist` | 0.3.19 |
| `frontend/package.json` (+ lock) | 0.3.19 |
| `MePage` 页脚 | 0.3.19 |
| `README.md` | 当前版本 0.3.19 |

## 测试

已跑（`node --experimental-strip-types`）：

- `frontend/src/lib/chartDay.test.ts`
- `frontend/src/lib/duplicates.test.ts`
- `frontend/src/lib/smartParse.test.ts`
- `frontend/src/lib/smartVoiceEvent.test.ts`
- `frontend/src/lib/virtList.test.ts`
- `npx vue-tsc --noEmit`

`recordListRefresh.test.ts` 仍会因 Node 无法加载 `@antdv-next/mobile` 的 `.css` 失败，属既有环境限制。
