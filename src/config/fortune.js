/** 签类标签：tag → 中文名 */
export const FORTUNE_TAGS = {
  wealth: '财运',
  love: '桃花',
  study: '学业',
  health: '平安',
  career: '事业',
  general: '福签',
};

/** 关键词映射（小写匹配，包含即命中；按此顺序优先，前面的优先） */
export const FORTUNE_KEYWORDS = {
  wealth: ['暴富', '发财', '有钱', '财运', '赚钱', '搞钱', '锦鲤', '红包'],
  love: ['脱单', '恋爱', '桃花', '结婚', '对象', '告白', '爱情', 'cp', '喜欢'],
  study: ['上岸', '考研', '考试', '学业', '毕业', 'offer', '学习', '高考', '四六级', '考公'],
  health: ['健康', '平安', '身体', '无病', '长寿', '早睡', '瘦', '减肥', '减肥成功'],
  career: ['事业', '升职', '加薪', '工作', '跳槽', '老板', '项目', '创业'],
};

/**
 * 签库：每条字段
 * {
 *   id: string,          // 唯一
 *   tag: keyof FORTUNE_TAGS,
 *   level: '上上签' | '上签' | '吉签',
 *   title: string,       // 签名，如「锦鲤附体签」
 *   phrase: string,      // 4–8 个汉字，用于夜空文字烟花（不含标点/英文）
 *   poem: string,        // 两句签诗，用「，」和「。」分隔
 *   blessing: string,    // 解签祝福语，≤ 40 字
 * }
 */
export const FORTUNES = [
  // 财运
  {
    id: 'wealth-koi',
    tag: 'wealth',
    level: '上上签',
    title: '锦鲤附体签',
    phrase: '锦鲤附体',
    poem: '金鳞跃浪迎新岁，财气盈门入户来。',
    blessing: '锦鲤跃门，财源广进，新岁钱包只进不出。',
  },
  {
    id: 'wealth-roll',
    tag: 'wealth',
    level: '上签',
    title: '财源滚滚签',
    phrase: '财源滚滚',
    poem: '春风得意财星照，日进斗金喜气扬。',
    blessing: '财星高照，正财偏财齐登门，日子越过越红火。',
  },
  {
    id: 'wealth-rich',
    tag: 'wealth',
    level: '上上签',
    title: '暴富暴瘦签',
    phrase: '暴富暴瘦',
    poem: '横财恰似春潮至，喜事连连笑口开。',
    blessing: '暴富与暴瘦同时到账，烦恼清零，好运满格。',
  },
  {
    id: 'wealth-redpack',
    tag: 'wealth',
    level: '吉签',
    title: '红包满满签',
    phrase: '红包满满',
    poem: '爆竹声中红包落，欢天喜地福满堂。',
    blessing: '红包收不停，惊喜接连来，手气旺到年尾。',
  },

  // 桃花
  {
    id: 'love-peach',
    tag: 'love',
    level: '上上签',
    title: '桃花朵朵签',
    phrase: '桃花朵朵',
    poem: '人面桃花相映红，良缘恰在春风中。',
    blessing: '桃花正旺，心动的人也在悄悄走向你。',
  },
  {
    id: 'love-single',
    tag: 'love',
    level: '上签',
    title: '脱单在望签',
    phrase: '脱单快乐',
    poem: '月老牵线红线绕，有情人儿终成双。',
    blessing: '月老在线营业，早日脱单，甜甜蜜蜜一整年。',
  },
  {
    id: 'love-mutual',
    tag: 'love',
    level: '上上签',
    title: '两情相悦签',
    phrase: '两情相悦',
    poem: '心有灵犀一点通，执手相看笑意浓。',
    blessing: '喜欢的人恰好也喜欢你，告白必有回响。',
  },
  {
    id: 'love-forever',
    tag: 'love',
    level: '吉签',
    title: '白首同心签',
    phrase: '白首同心',
    poem: '红绳系定三生约，白首同心共此生。',
    blessing: '情比金坚，细水长流，岁岁常相伴。',
  },

  // 学业
  {
    id: 'study-land',
    tag: 'study',
    level: '上上签',
    title: '一举上岸签',
    phrase: '成功上岸',
    poem: '书山有路勤为径，金榜题名正当时。',
    blessing: '挑灯夜读终有回响，一战上岸，如愿以偿。',
  },
  {
    id: 'study-pass',
    tag: 'study',
    level: '上签',
    title: '逢考必过签',
    phrase: '逢考必过',
    poem: '笔下生花如有神，旗开得胜笑开颜。',
    blessing: '考场上思路如泉涌，逢考必过，高分稳过线。',
  },
  {
    id: 'study-list',
    tag: 'study',
    level: '上上签',
    title: '金榜题名签',
    phrase: '金榜题名',
    poem: '寒窗苦读终不负，一朝题名天下知。',
    blessing: '金榜题名，前程似锦，心仪的学校在等你。',
  },
  {
    id: 'study-gain',
    tag: 'study',
    level: '吉签',
    title: '学业有成签',
    phrase: '学业有成',
    poem: '晨读夜习不辞苦，学有所成展宏图。',
    blessing: '学业步步高升，收获满满，不负每一份努力。',
  },

  // 平安
  {
    id: 'health-joy',
    tag: 'health',
    level: '上上签',
    title: '平安喜乐签',
    phrase: '平安喜乐',
    poem: '岁岁常欢愉，年年皆胜意。',
    blessing: '身体安康，家人无恙，每一天都平安喜乐。',
  },
  {
    id: 'health-strong',
    tag: 'health',
    level: '上签',
    title: '身强体壮签',
    phrase: '身强体壮',
    poem: '清晨一碗热粥暖，夜来好梦到天明。',
    blessing: '吃得香睡得稳，早睡早起，元气满满一整年。',
  },
  {
    id: 'health-safe',
    tag: 'health',
    level: '上签',
    title: '无病无灾签',
    phrase: '无病无灾',
    poem: '春风拂面百病消，欢声笑语绕家门。',
    blessing: '小病远离，大病不扰，全家健康顺遂。',
  },

  // 事业
  {
    id: 'career-raise',
    tag: 'career',
    level: '上上签',
    title: '升职加薪签',
    phrase: '升职加薪',
    poem: '步步高升登云梯，薪满意足笑开颜。',
    blessing: '升职加薪喜事连，老板赏识同事服，事业节节高。',
  },
  {
    id: 'career-fly',
    tag: 'career',
    level: '上签',
    title: '事业腾飞签',
    phrase: '事业腾飞',
    poem: '宏图大展风云起，事业腾飞步步高。',
    blessing: '项目顺利，贵人相助，事业如日中天。',
  },
  {
    id: 'career-startup',
    tag: 'career',
    level: '吉签',
    title: '创业有成签',
    phrase: '创业有成',
    poem: '敢闯敢拼开新局，同心同德谱华章。',
    blessing: '新点子落地生金，伙伴靠谱，事业蒸蒸日上。',
  },

  // 福签
  {
    id: 'general-wish',
    tag: 'general',
    level: '上上签',
    title: '万事如意签',
    phrase: '万事如意',
    poem: '新岁钟声辞旧岁，万事如意福临门。',
    blessing: '心想事成，万事顺遂，新的一年好运连连。',
  },
  {
    id: 'general-dream',
    tag: 'general',
    level: '上签',
    title: '心想事成签',
    phrase: '心想事成',
    poem: '星河长明照前路，所求皆愿步步甜。',
    blessing: '心里所想的都能实现，所盼的都在路上。',
  },
  {
    id: 'general-peace',
    tag: 'general',
    level: '上上签',
    title: '岁岁平安签',
    phrase: '岁岁平安',
    poem: '灯火万家辞旧岁，钟声一响启新程。',
    blessing: '年年有今日，岁岁皆平安，团圆常伴左右。',
  },
  {
    id: 'general-luck',
    tag: 'general',
    level: '吉签',
    title: '好运连连签',
    phrase: '好运连连',
    poem: '瑞雪纷飞兆丰年，喜鹊登枝报佳音。',
    blessing: '好运接二连三，惊喜不期而至，日日皆欢喜。',
  },
  {
    id: 'general-future',
    tag: 'general',
    level: '上签',
    title: '未来可期签',
    phrase: '未来可期',
    poem: '扬帆起航向远方，前路繁花正盛开。',
    blessing: '过去的都释怀，未来的皆可期，勇敢向前走。',
  },
];

/** 清洗关键词：非字符串 → ''，去空白，转小写，截断到 12 字符 */
export function sanitizeKeyword(input) {
  if (typeof input !== 'string') return '';
  return input.replace(/\s+/g, '').toLowerCase().slice(0, 12);
}

/** 关键词 → tag；空串或无命中 → 'general'；大小写/前后空白不敏感 */
export function matchFortuneTag(keyword) {
  const kw = sanitizeKeyword(keyword);
  if (!kw) return 'general';
  for (const [tag, words] of Object.entries(FORTUNE_KEYWORDS)) {
    if (words.some((word) => kw.includes(word))) return tag;
  }
  return 'general';
}

/**
 * 抽签：
 * - 由 keyword 匹配 tag；在该 tag 的签池中随机（rng 可注入，默认 Math.random）
 * - 签池中若有多条且抽中 excludeId，则重抽（保证不与上一次相同）；签池只有 1 条时允许返回它
 * - 签池为空（不应发生）时回退到全体 FORTUNES
 * @param {{ keyword?: string, excludeId?: string | null, rng?: () => number, pool?: object[] }} [options]
 *   pool 为可选签池，默认 FORTUNES（便于测试注入小签池）
 * @returns {object} 一条签
 */
export function drawFortune(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const { keyword = '', excludeId = null, rng = Math.random, pool = FORTUNES } = opts;

  const all = Array.isArray(pool) && pool.length > 0 ? pool : FORTUNES;
  const tag = matchFortuneTag(keyword);
  let candidates = all.filter((f) => f && f.tag === tag);
  if (candidates.length === 0) candidates = all;

  // 排除上次签文，保证不与上一次相同；签池仅剩一条时允许重复
  const others = excludeId == null ? candidates : candidates.filter((f) => f.id !== excludeId);
  const list = others.length > 0 ? others : candidates;

  const raw = typeof rng === 'function' ? Number(rng()) : Math.random();
  const v = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 1 - Number.EPSILON) : 0;
  const index = Math.min(list.length - 1, Math.floor(v * list.length));
  return list[index];
}

/**
 * 随机抽一条祝福签（不按关键词分池，全部签等概率），避免与 excludeId 连续重复
 * @param {{ excludeId?: string | null, rng?: () => number, pool?: object[] }} [options]
 * @returns {object} 一条签
 */
export function drawRandomFortune(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const { excludeId = null, rng = Math.random, pool = FORTUNES } = opts;
  const all = Array.isArray(pool) && pool.length > 0 ? pool : FORTUNES;
  const others = excludeId == null ? all : all.filter((f) => f && f.id !== excludeId);
  const list = others.length > 0 ? others : all;
  const raw = typeof rng === 'function' ? Number(rng()) : Math.random();
  const v = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 1 - Number.EPSILON) : 0;
  return list[Math.min(list.length - 1, Math.floor(v * list.length))];
}
