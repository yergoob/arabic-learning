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

// 音频缓存 Map: key = "voiceId_wordId", value = Audio 对象或 Blob URL
const audioCache = new Map();
// 缓存统计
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
 * 加载词汇数据（带缓存）
 * 使用 sessionStorage 缓存 words.json，避免重复请求
 * @returns {Promise<Array>} 词汇数组
 */
async function loadWordData() {
    try {
        // 尝试从 sessionStorage 读取缓存
        const cached = sessionStorage.getItem('wordData');
        if (cached) {
            wordData = JSON.parse(cached);
            totalWords = wordData.length;
            console.log(`从缓存加载 ${totalWords} 个词汇`);
            return wordData;
        }

        const base = getBasePath();
        const response = await fetch(base + 'words.json');
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        wordData = await response.json();
        totalWords = wordData.length;

        // 存入 sessionStorage 缓存
        try {
            sessionStorage.setItem('wordData', JSON.stringify(wordData));
        } catch (e) {
            // sessionStorage 可能存不下（约5MB限制），忽略
            console.warn('sessionStorage 缓存失败:', e.message);
        }

        console.log(`成功加载 ${totalWords} 个词汇`);
        return wordData;
    } catch (error) {
        console.error('加载词汇数据失败:', error);
        // 显示错误信息
        document.querySelectorAll('.content, .listen-list').forEach(el => {
            el.innerHTML = `<div class="error-msg" style="padding:40px;text-align:center;color:#999;">加载数据失败，请刷新页面重试</div>`;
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
function preloadAudioBatch(ids, voiceId) {
    const voice = voiceId || currentVoiceId;
    ids.forEach(id => {
        if (audioCache.has(id)) return; // 已缓存（按单词ID）
        const path = getAudioPath(id, voice);
        const audio = new Audio();
        audio.preload = 'auto';
        audio.src = path;
        audio.load();
        audioCache.set(id, audio);
    });
}

/**
 * 获取缓存的音频 Blob URL，如果没有则 fetch 并缓存
 * 缓存按单词 ID 索引，不管音色，同一个单词只加载一次
 * 使用 Blob URL 避免移动端浏览器重复请求和 Audio 对象限制
 * @param {string} id - 词汇ID
 * @param {string} [voiceId] - 音色ID
 * @returns {Promise<string>} Blob URL
 */
async function getCachedAudioUrl(id, voiceId) {
    const voice = voiceId || currentVoiceId;
    // 按单词 ID 缓存 Blob URL
    if (audioCache.has(id)) {
        cacheHits++;
        return audioCache.get(id);
    }
    cacheMisses++;
    const path = getAudioPath(id, voice);
    try {
        const response = await fetch(path);
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        audioCache.set(id, url);
        return url;
    } catch (e) {
        console.error('加载音频失败:', path, e);
        return path; // fallback 到原始路径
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
    // 释放所有 Blob URL
    for (const value of audioCache.values()) {
        if (typeof value === 'string' && value.startsWith('blob:')) {
            URL.revokeObjectURL(value);
        }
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



