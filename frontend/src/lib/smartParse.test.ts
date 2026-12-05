import { parseSmartText } from './smartParse.ts'

const now = new Date(2026, 11, 5, 14, 30, 0) // 2026-12-05 14:30 local

function assert(cond: any, msg: string) {
  if (!cond) throw new Error(msg)
}

function run() {
  let ds = parseSmartText('昨天下午三点喂了150毫升奶粉', now)
  assert(ds.length === 1, 'formula count')
  assert(ds[0].type === 'feed' && ds[0].date === '2026-12-04' && ds[0].time === '15:00', 'formula dt ' + JSON.stringify(ds[0]))
  assert(ds[0].fields.mode === '瓶喂' && ds[0].fields.ml === 150, 'formula fields')
  assert(!ds[0].inferred.includes('日期') && !ds[0].inferred.includes('时间'), 'formula inferred')

  ds = parseSmartText('今天8点拉了黄色糊糊便便，量多', now)
  assert(ds.length === 1 && ds[0].type === 'poop' && ds[0].time === '08:00', 'poop')
  assert(ds[0].fields.color === '黄' && ds[0].fields.texture === '糊状' && ds[0].fields.amount === '多', 'poop fields')

  ds = parseSmartText('刚才体温37.2', now)
  assert(ds[0].type === 'temp' && ds[0].time === '14:30' && ds[0].fields.celsius === 37.2, 'temp')

  ds = parseSmartText('昨天晚上9点给了伊可新', now)
  assert(ds[0].type === 'medicine' && ds[0].date === '2026-12-04' && ds[0].time === '21:00' && ds[0].fields.name === '伊可新', 'medicine')

  ds = parseSmartText('15:26 母乳10分钟，16:00换尿布', now)
  assert(ds.length === 2, 'multi ' + ds.length)
  assert(ds[0].type === 'feed' && ds[0].time === '15:26' && ds[0].fields.mode === '亲喂' && ds[0].fields.minutes === 10, 'multi feed')
  assert(ds[1].type === 'diaper' && ds[1].time === '16:00' && ds[1].fields.kind === '尿', 'multi diaper')
  assert(ds[0].inferred.includes('日期') && ds[1].inferred.includes('日期'), 'multi inferred date')

  ds = parseSmartText('前天下午洗澡', now)
  assert(ds[0].type === 'bath' && ds[0].date === '2026-12-03' && ds[0].inferred.includes('时间'), 'bath')

  ds = parseSmartText('周五上午10点吸奶40毫升 双侧', now)
  assert(ds[0].type === 'pump' && ds[0].date === '2026-12-04' && ds[0].time === '10:00' && ds[0].fields.ml === 40 && ds[0].fields.side === '双侧', 'pump')

  ds = parseSmartText('昨天晚上9点睡觉\n今天早上7点醒来\n刚才吐奶了一点', now)
  assert(ds.length === 3, 'sleep spit count')
  assert(ds[0].type === 'sleep' && ds[0].fields.action === 'start' && ds[0].date === '2026-12-04' && ds[0].time === '21:00', 'sleep start')
  assert(ds[1].type === 'sleep' && ds[1].fields.action === 'end' && ds[1].date === '2026-12-05' && ds[1].time === '07:00', 'sleep end')
  assert(ds[2].type === 'spit' && ds[2].time === '14:30' && ds[2].fields.amount === '少', 'spit')

  ds = parseSmartText('2026年11月2日中午12点辅食南瓜泥30克', now)
  assert(ds[0].type === 'food' && ds[0].date === '2026-11-02' && ds[0].time === '12:00' && ds[0].fields.grams === 30, 'food')

  ds = parseSmartText('喂了190毫升奶粉', now, '2026-12-01')
  assert(ds[0].date === '2026-12-01' && ds[0].inferred.includes('日期') && ds[0].fields.ml === 190, 'default date')

  assert(parseSmartText('   ', now).length === 0, 'empty')

  ds = parseSmartText('15:26 母乳10分钟\n16:00 换尿布', now)
  assert(ds.length === 2, 'newline count ' + ds.length)
  assert(ds[0].type === 'feed' && ds[0].time === '15:26' && ds[0].fields.minutes === 10, 'newline feed')
  assert(ds[1].type === 'diaper' && ds[1].time === '16:00', 'newline diaper')

  ds = parseSmartText('妈妈 15:26\n母乳10分钟\n\n妈妈 16:00\n换尿布\n\n妈妈 16:30\n体温37.2', now)
  assert(ds.length === 3, 'wechat count ' + ds.length + ' ' + JSON.stringify(ds.map(d => d.type + d.time)))
  assert(ds[0].type === 'feed' && ds[0].time === '15:26' && ds[0].fields.mode === '亲喂' && ds[0].fields.minutes === 10, 'wechat feed')
  assert(ds[1].type === 'diaper' && ds[1].time === '16:00' && ds[1].fields.kind === '尿', 'wechat diaper')
  assert(ds[2].type === 'temp' && ds[2].time === '16:30' && ds[2].fields.celsius === 37.2, 'wechat temp')

  ds = parseSmartText('15:26 母乳10分钟 16:00 换尿布 16:30 体温37.2', now)
  assert(ds.length === 3, 'ocr count ' + ds.length + ' ' + JSON.stringify(ds.map(d => [d.type, d.time])))
  assert(ds[0].type === 'feed' && ds[0].time === '15:26', 'ocr feed')
  assert(ds[1].type === 'diaper' && ds[1].time === '16:00', 'ocr diaper')
  assert(ds[2].type === 'temp' && ds[2].time === '16:30' && ds[2].fields.celsius === 37.2, 'ocr temp')

  ds = parseSmartText('1. 15:26 母乳10分钟 2. 16:00换尿布', now)
  assert(ds.length === 2 && ds[0].type === 'feed' && ds[0].time === '15:26' && ds[1].type === 'diaper' && ds[1].time === '16:00', 'numbered ' + JSON.stringify(ds.map(d => d.type + d.time)))

  ds = parseSmartText('①15:26母乳10分钟②16:00换尿布', now)
  assert(ds.length === 2 && ds[0].type === 'feed' && ds[1].type === 'diaper' && ds[1].time === '16:00', 'circled ' + ds.length)

  ds = parseSmartText('下午三点喂了150毫升奶粉然后四点换尿布', now)
  assert(ds.length === 2, 'then count ' + ds.length)
  assert(ds[0].type === 'feed' && ds[0].time === '15:00' && ds[0].fields.ml === 150, 'then feed')
  assert(ds[1].type === 'diaper' && ds[1].time === '16:00', 'then diaper ' + ds[1].time)

  ds = parseSmartText('15:00喂了120毫升奶粉然后16:10换尿布然后16:40洗澡', now)
  assert(ds.length === 3 && ds[0].type === 'feed' && ds[1].type === 'diaper' && ds[2].type === 'bath', 'then three ' + ds.map(d => d.type).join(','))
  assert(ds[0].time === '15:00' && ds[1].time === '16:10' && ds[2].time === '16:40', 'then three times')

  ds = parseSmartText('昨天下午三点喂了150毫升奶粉', now)
  assert(ds.length === 1 && ds[0].type === 'feed' && ds[0].time === '15:00', 'single still one')

  assert(parseSmartText('今天天气真好，出去玩啦', now).length === 0, 'junk cn')
  assert(parseSmartText('hello 123 随便写写', now).length === 0, 'junk ascii')
  assert(parseSmartText('刚才吐奶了一点', now).length === 1, 'yidian still one')
  ds = parseSmartText('吐奶了一点', now)
  assert(ds.length === 1 && ds[0].type === 'spit' && ds[0].time === '14:30' && ds[0].fields.amount === '少', 'yidian amount ' + JSON.stringify(ds[0]))
  ds = parseSmartText('下午三点喂了150毫升奶粉，一点换尿布', now)
  assert(ds.length === 2 && ds[0].time === '15:00' && ds[1].type === 'diaper' && ds[1].time === '13:00', 'carry yidian ' + (ds[1] && ds[1].time))

  ds = parseSmartText('下午三点奶粉150', now)
  assert(ds.length === 1 && ds[0].type === 'feed' && ds[0].time === '15:00' && ds[0].fields.ml === 150 && ds[0].fields.mode === '瓶喂', 'bare ml ' + JSON.stringify(ds[0]))
  assert(ds[0].inferred.includes('奶量') && !ds[0].inferred.includes('时间'), 'bare ml inferred')

  ds = parseSmartText('8点瓶喂120', now)
  assert(ds[0].time === '08:00' && ds[0].fields.ml === 120, 'bare bottle ' + JSON.stringify(ds[0]))

  ds = parseSmartText('亲喂10', now)
  assert(ds[0].fields.mode === '亲喂' && ds[0].fields.minutes === 10 && ds[0].inferred.includes('时长'), 'bare minutes ' + JSON.stringify(ds[0]))

  ds = parseSmartText('15:26 母乳10', now)
  assert(ds[0].time === '15:26' && ds[0].fields.minutes === 10 && ds[0].fields.ml == null, 'clock not minutes ' + JSON.stringify(ds[0]))

  ds = parseSmartText('下午3点10分亲喂15', now)
  assert(ds[0].time === '15:10' && ds[0].fields.minutes === 15, 'clock 10分 is not duration ' + JSON.stringify(ds[0]))

  ds = parseSmartText('喂了一百五十奶粉', now)
  assert(ds[0].fields.ml === 150 && ds[0].inferred.includes('奶量'), 'cn ml ' + JSON.stringify(ds[0]))

  ds = parseSmartText('亲喂二十', now)
  assert(ds[0].fields.minutes === 20 && ds[0].inferred.includes('时长'), 'cn minutes ' + JSON.stringify(ds[0]))

  ds = parseSmartText('中午12点辅食南瓜泥30', now)
  assert(ds[0].type === 'food' && ds[0].time === '12:00' && ds[0].fields.grams === 30 && ds[0].fields.food === '南瓜泥', 'bare grams ' + JSON.stringify(ds[0]))
  assert(ds[0].inferred.includes('克数'), 'grams inferred')

  ds = parseSmartText('吸奶40', now)
  assert(ds[0].type === 'pump' && ds[0].fields.ml === 40 && ds[0].inferred.includes('奶量'), 'bare pump ' + JSON.stringify(ds[0]))

  ds = parseSmartText('吸奶40 10分钟', now)
  assert(ds[0].fields.ml === 40 && ds[0].fields.minutes === 10, 'pump both ' + JSON.stringify(ds[0].fields))

  ds = parseSmartText('洗澡15', now)
  assert(ds[0].type === 'bath' && ds[0].fields.minutes === 15, 'bare bath ' + JSON.stringify(ds[0]))

  ds = parseSmartText('睡了2小时', now)
  assert(ds[0].type === 'sleep' && ds[0].fields.minutes === 120 && !ds[0].inferred.includes('时长'), 'hours ' + JSON.stringify(ds[0]))

  ds = parseSmartText('散步20', now)
  assert(ds[0].type === 'activity' && ds[0].fields.minutes === 20 && ds[0].fields.scene === '散步', 'bare activity ' + JSON.stringify(ds[0]))

  ds = parseSmartText('体温37', now)
  assert(ds[0].type === 'temp' && ds[0].fields.celsius === 37, 'bare temp ' + JSON.stringify(ds[0]))

  ds = parseSmartText('昨天晚上9点给了伊可新1', now)
  assert(ds[0].type === 'medicine' && ds[0].time === '21:00' && ds[0].fields.name === '伊可新' && ds[0].fields.dose === '1', 'bare dose ' + JSON.stringify(ds[0]))
  assert(ds[0].inferred.includes('剂量'), 'dose inferred')

  console.log('smartParse tests passed')
}

run()
