/**
 * data.js - 加载 words.json 数据
 * 使用 fetch 异步加载词汇数据
 * 包含 Service Worker 缓存策略
 */

// 全局词汇数据
let wordData = [];
let totalWords = 0;

// 当前学习的批次（每次加载一批词，避免一次性加载太多）
const BATCH_SIZE = 100;

// 音频缓存 Map: key = "voiceId_wordId", value = Blob URL Promise
// 连续播放不能无限持有 Blob，否则几百到上千个音频后 WebView 会因内存压力卡死。
const audioCache = new Map();
const MAX_AUDIO_CACHE_ENTRIES = 48;
// 缓存统计（界面上可能用于调试）
let cacheHits = 0;
let cacheMisses = 0;

/**
 * 获取当前页面相对于项目根目录的路径前缀
 * 如果页面在 html/ 子目录下，需要加 "../"
 */
function getBasePath() {
    // 检查当前页面路径是否在子目录中
    const path = window.location.pathname;
    if (path.includes('/html/')) {
        return '../';
    }
    return '';
}

/**
 * 从打包资源或同源 HTTP 服务加载词汇。
 * 不使用 sessionStorage：8 MB 的 vocab JSON 会超过多数 WebView 的 5 MB 配额，
 * 写入失败时会反复解析整份数据，导致移动端首次进入卡顿。
 * @returns {Promise<Array>} 词汇数组
 */
async function loadWordData() {
    if (wordData.length) return wordData;

    try {
        const base = getBasePath();
        const response = await fetch(base + 'words.json');
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        const data = await response.json();
        if (!Array.isArray(data) || !data.length) {
            throw new Error('词汇数据为空或格式错误');
        }
        wordData = data;
        totalWords = wordData.length;
        console.log(`成功加载 ${totalWords} 个词汇`);
        return wordData;
    } catch (error) {
        console.error('加载词汇数据失败:', error);
        document.querySelectorAll('.content, .listen-list, #practice-container').forEach(el => {
            el.innerHTML = '<div class="error-msg" style="padding:40px;text-align:center;color:#999;">加载数据失败，请刷新页面重试</div>';
        });
        return [];
    }
}

/**
 * 获取音频文件路径（带缓存）
 * 缓存已加载的 Audio 对象，避免重复请求
 * @param {string} id 词汇ID
 * @param {string} [voiceId] 音色ID，不传则使用当前选中的音色
 * @returns {string} 音频路径
 */
function getAudioPath(id, voiceId) {
    const base = getBasePath();
    const voice = voiceId || currentVoiceId;
    return `${base}edge_tts/${voice}/${id}.mp3`;
}

/**
 * 预加载一批音频文件
 * @param {Array} ids - 词汇ID数组
 * @param {string} [voiceId] - 音色ID
 */
function getAudioCacheKey(id, voiceId) {
    return `${voiceId || currentVoiceId}:${id}`;
}

function preloadAudioBatch(ids, voiceId) {
    const voice = voiceId || currentVoiceId;
    ids.forEach(id => {
        if (!audioCache.has(getAudioCacheKey(id, voice))) {
            getCachedAudioUrl(id, voice).catch(() => {});
        }
    });
}

/**
 * 获取与音色匹配的音频 Blob URL。失败的 promise 会从缓存移除，避免一次
 * 网络错误永久污染该词，也避免按词 ID 缓存却返回另一音色的音频。
 * @param {string} id
 * @param {string} [voiceId]
 * @returns {Promise<string>} Blob URL，失败时返回原始路径
 */
function getCachedAudioUrl(id, voiceId) {
    const voice = voiceId || currentVoiceId;
    const cacheKey = getAudioCacheKey(id, voice);
    if (audioCache.has(cacheKey)) {
        cacheHits++;
        // 命中时移到 Map 末尾，形成 LRU 顺序；LRU 淘汰不会释放正在播放的最新项。
        const cached = audioCache.get(cacheKey);
        audioCache.delete(cacheKey);
        audioCache.set(cacheKey, cached);
        return cached;
    }

    cacheMisses++;
    const path = getAudioPath(id, voice);
    // 多个调用同时请求同一音频时复用同一个 Promise，避免并行 fetch 浪费移动端内存/连接。
    const pending = fetch(path)
        .then(response => {
            if (!response.ok) throw new Error(`HTTP ${response.status}: ${path}`);
            return response.blob();
        })
        .then(blob => {
            // 只有 fetch 成功且得到有效 Blob 才创建 URL；空响应或错误不进入音频缓存。
            if (!blob.size) throw new Error(`Empty audio response: ${path}`);
            return URL.createObjectURL(blob);
        })
        .catch(error => {
            audioCache.delete(cacheKey);
            console.error('加载音频失败:', path, error);
            return path;
        });
    audioCache.set(cacheKey, pending);
    trimAudioCache();
    return pending;
}

function releaseAudioCacheEntry(value) {
    Promise.resolve(value).then(cached => {
        if (typeof cached === 'string' && cached.startsWith('blob:')) {
            URL.revokeObjectURL(cached);
        }
    }).catch(() => {});
}

function trimAudioCache() {
    while (audioCache.size > MAX_AUDIO_CACHE_ENTRIES) {
        const oldestKey = audioCache.keys().next().value;
        if (oldestKey === undefined) break;
        const oldestValue = audioCache.get(oldestKey);
        audioCache.delete(oldestKey);
        releaseAudioCacheEntry(oldestValue);
    }
}

/**
 * 获取缓存统计信息
 * @returns {string}
 */
function getCacheStats() {
    const total = cacheHits + cacheMisses;
    const hitRate = total > 0 ? Math.round((cacheHits / total) * 100) : 0;
    return `音频缓存: ${audioCache.size} 个文件 | 命中率: ${hitRate}% (${cacheHits}/${total})`;
}

/**
 * 清空音频缓存（释放 Blob URL）
 */
function clearAudioCache() {
    for (const value of audioCache.values()) {
        releaseAudioCacheEntry(value);
    }
    audioCache.clear();
    cacheHits = 0;
    cacheMisses = 0;
    console.log('音频缓存已清空');
}

/**
 * 获取指定索引范围的词汇
 * @param {number} start 起始索引
 * @param {number} count 数量
 * @returns {Array} 词汇子集
 */
function getWordBatch(start, count = BATCH_SIZE) {
    return wordData.slice(start, start + count);
}

/**
 * 根据 ID 获取词汇
 * @param {string} id 词汇ID
 * @returns {Object|null} 词汇对象
 */
function getWordById(id) {
    return wordData.find(w => w.id === id) || null;
}

// 可用的音色列表
const VOICE_LIST = [
    { id: 'ar-EG-SalmaNeural', label: 'Salma (埃及女声)' },
    { id: 'ar-LB-RamiNeural', label: 'Rami (黎巴嫩男声)' },
    { id: 'ar-SA-HamedNeural', label: 'Hamed (沙特男声)' },
    { id: 'ar-SA-ZariyahNeural', label: 'Zariyah (沙特女声)' },
];

// 当前选中的音色ID（默认埃及女声）
let currentVoiceId = 'ar-EG-SalmaNeural';

/**
 * 设置音色
 * @param {string} voiceId 音色ID
 */
function setVoice(voiceId) {
    currentVoiceId = voiceId;
}

/**
 * 获取当前音色ID
 * @returns {string}
 */
function getCurrentVoiceId() {
    return currentVoiceId;
}

/**
 * 获取随机音色ID
 * @returns {string}
 */
function getRandomVoiceId() {
    const randomIndex = Math.floor(Math.random() * VOICE_LIST.length);
    return VOICE_LIST[randomIndex].id;
}



