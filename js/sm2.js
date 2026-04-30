/**
 * sm2.js - SM-2 间隔重复算法
 * 根据答题正确率和用时自动计算 quality，管理每个词的复习间隔
 * 数据存储在 localStorage
 */

// ==================== 常量 ====================

const SM2_STORAGE_KEY = 'sm2_data';
const SM2_PROGRESS_KEY = 'sm2_progress';
const SM2_STATS_KEY = 'sm2_stats';

// 最大间隔天数（超过此值不再增长，防止永久遗忘）
const MAX_INTERVAL_DAYS = 365;

// 初始 easiness
const DEFAULT_EASINESS = 2.5;

// 最大轻松度（防止间隔增长过快）
const MAX_EASINESS = 2.8;

// ==================== 数据结构 ====================

/**
 * 每个词的 SM-2 数据
 * @typedef {Object} SM2Item
 * @property {number} easiness - 轻松度 (1.3~∞)
 * @property {number} interval - 当前间隔天数
 * @property {number} repetitions - 连续正确次数
 * @property {string} nextReview - 下次复习日期 "YYYY-MM-DD"
 * @property {string} lastReview - 上次复习日期 "YYYY-MM-DD"
 * @property {number} correctCount - 总正确次数
 * @property {number} wrongCount - 总错误次数
 */

// ==================== 核心算法 ====================

/**
 * 根据答题时间和正确率自动计算 quality (0-5)
 * @param {boolean} isCorrect - 是否答对
 * @param {number} responseTimeMs - 答题用时（毫秒）
 * @returns {number} quality 0-5
 */
function calcQuality(isCorrect, responseTimeMs) {
    if (!isCorrect) {
        return 0; // 答错 → 完全忘记
    }
    // 答对，根据用时判断
    const seconds = responseTimeMs / 1000;
    if (seconds < 2) return 5;   // 非常轻松
    if (seconds < 5) return 4;   // 轻松
    if (seconds < 10) return 3;  // 正确
    return 2;                     // 犹豫
}

/**
 * 执行 SM-2 算法，更新一个词的数据
 * @param {SM2Item} item - 当前词的数据
 * @param {number} quality - 评分 (0-5)
 * @returns {SM2Item} 更新后的数据
 */
function sm2Update(item, quality) {
    const now = new Date();
    const today = formatDate(now);

    // 深拷贝避免修改引用
    const result = { ...item };
    result.lastReview = today;

    if (quality < 3) {
        // 答错或犹豫 → 重置
        result.repetitions = 0;
        result.interval = 1;
    } else {
        // 答对 → 计算间隔
        if (result.repetitions === 0) {
            result.interval = 1;
        } else if (result.repetitions === 1) {
            result.interval = 6;
        } else {
            result.interval = Math.round(result.interval * result.easiness);
        }
        // 限制最大间隔
        if (result.interval > MAX_INTERVAL_DAYS) {
            result.interval = MAX_INTERVAL_DAYS;
        }
        result.repetitions++;
    }

    // 更新 easiness（限制最大 2.8，最小 1.3）
    result.easiness = Math.min(MAX_EASINESS, Math.max(
        1.3,
        result.easiness + 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)
    ));

    // 计算下次复习日期
    const nextDate = new Date(now);
    nextDate.setDate(nextDate.getDate() + result.interval);
    result.nextReview = formatDate(nextDate);

    // 统计
    if (quality >= 3) {
        result.correctCount = (result.correctCount || 0) + 1;
    } else {
        result.wrongCount = (result.wrongCount || 0) + 1;
    }

    return result;
}

/**
 * 获取一个词的初始 SM-2 数据
 * @returns {SM2Item}
 */
function createDefaultSM2Item() {
    const today = formatDate(new Date());
    return {
        easiness: DEFAULT_EASINESS,
        interval: 0,
        repetitions: 0,
        nextReview: today, // 新词今天就可以学
        lastReview: '',
        correctCount: 0,
        wrongCount: 0
    };
}

// ==================== 数据读写 ====================

/**
 * 获取所有词的 SM-2 数据
 * @returns {Object} key=wordId, value=SM2Item
 */
function loadSM2Data() {
    try {
        const raw = localStorage.getItem(SM2_STORAGE_KEY);
        return raw ? JSON.parse(raw) : {};
    } catch (e) {
        console.error('加载 SM-2 数据失败:', e);
        return {};
    }
}

/**
 * 保存所有词的 SM-2 数据
 * @param {Object} data
 */
function saveSM2Data(data) {
    try {
        localStorage.setItem(SM2_STORAGE_KEY, JSON.stringify(data));
    } catch (e) {
        console.error('保存 SM-2 数据失败:', e);
    }
}

/**
 * 获取一个词的 SM-2 数据，不存在则返回默认值
 * @param {string} wordId
 * @returns {SM2Item}
 */
function getSM2Item(wordId) {
    const data = loadSM2Data();
    if (!data[wordId]) {
        data[wordId] = createDefaultSM2Item();
    }
    return data[wordId];
}

/**
 * 更新一个词的 SM-2 数据
 * @param {string} wordId
 * @param {number} quality - 评分 (0-5)
 * @returns {SM2Item} 更新后的数据
 */
function updateSM2Item(wordId, quality) {
    const data = loadSM2Data();
    const item = data[wordId] || createDefaultSM2Item();
    data[wordId] = sm2Update(item, quality);
    saveSM2Data(data);
    updateStats(quality);
    return data[wordId];
}

/**
 * 根据答题时间和正确率自动更新 SM-2 数据
 * @param {string} wordId
 * @param {boolean} isCorrect
 * @param {number} responseTimeMs
 * @returns {SM2Item}
 */
function autoUpdateSM2(wordId, isCorrect, responseTimeMs) {
    const quality = calcQuality(isCorrect, responseTimeMs);
    return updateSM2Item(wordId, quality);
}

// ==================== 查询 ====================

/**
 * 获取今天待复习的词 ID 列表
 * @returns {string[]}
 */
function getTodayReviewIds() {
    const today = formatDate(new Date());
    const data = loadSM2Data();
    const ids = [];
    for (const [wordId, item] of Object.entries(data)) {
        if (item.nextReview && item.nextReview <= today) {
            ids.push(wordId);
        }
    }
    return ids;
}

/**
 * 获取所有从未复习过的词 ID（新词）
 * @param {string[]} allWordIds - 所有词的 ID 列表
 * @returns {string[]}
 */
function getNewWordIds(allWordIds) {
    const data = loadSM2Data();
    return allWordIds.filter(id => !data[id] || data[id].repetitions === 0);
}

/**
 * 获取学习进度
 * @returns {Object} { currentIndex, lastStudyDate }
 */
function getProgress() {
    try {
        const raw = localStorage.getItem(SM2_PROGRESS_KEY);
        return raw ? JSON.parse(raw) : { currentIndex: 0, lastStudyDate: '' };
    } catch (e) {
        return { currentIndex: 0, lastStudyDate: '' };
    }
}

/**
 * 保存学习进度
 * @param {number} currentIndex
 */
function saveProgress(currentIndex) {
    try {
        localStorage.setItem(SM2_PROGRESS_KEY, JSON.stringify({
            currentIndex,
            lastStudyDate: formatDate(new Date())
        }));
    } catch (e) {
        console.error('保存进度失败:', e);
    }
}

// ==================== 统计 ====================

/**
 * 更新统计
 * @param {number} quality
 */
function updateStats(quality) {
    try {
        const raw = localStorage.getItem(SM2_STATS_KEY);
        const stats = raw ? JSON.parse(raw) : { totalReviews: 0, todayReviews: 0, streakDays: 0, lastDate: '' };
        stats.totalReviews++;
        const today = formatDate(new Date());
        if (stats.lastDate === today) {
            stats.todayReviews++;
        } else {
            // 检查是否连续
            const yesterday = new Date();
            yesterday.setDate(yesterday.getDate() - 1);
            if (stats.lastDate === formatDate(yesterday)) {
                stats.streakDays++;
            } else {
                stats.streakDays = 1;
            }
            stats.todayReviews = 1;
            stats.lastDate = today;
        }
        localStorage.setItem(SM2_STATS_KEY, JSON.stringify(stats));
    } catch (e) {
        console.error('更新统计失败:', e);
    }
}

/**
 * 获取统计信息
 * @returns {Object}
 */
function getStats() {
    try {
        const raw = localStorage.getItem(SM2_STATS_KEY);
        return raw ? JSON.parse(raw) : { totalReviews: 0, todayReviews: 0, streakDays: 0, lastDate: '' };
    } catch (e) {
        return { totalReviews: 0, todayReviews: 0, streakDays: 0, lastDate: '' };
    }
}

// ==================== 工具函数 ====================

/**
 * 格式化日期为 YYYY-MM-DD
 * @param {Date} date
 * @returns {string}
 */
function formatDate(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

/**
 * 获取今天待复习数量
 * @returns {number}
 */
function getTodayReviewCount() {
    return getTodayReviewIds().length;
}

/**
 * 获取所有词的学习状态摘要
 * @param {string[]} allWordIds
 * @returns {Object} { learned, reviewing, new }
 */
function getLearningSummary(allWordIds) {
    const data = loadSM2Data();
    let learned = 0;    // interval >= 30 天，基本掌握
    let reviewing = 0;  // 正在复习中
    let newCount = 0;   // 从未学过

    for (const id of allWordIds) {
        const item = data[id];
        if (!item || item.repetitions === 0) {
            newCount++;
        } else if (item.interval >= 30) {
            learned++;
        } else {
            reviewing++;
        }
    }
    return { learned, reviewing, new: newCount };
}

// ==================== 调试工具 ====================

// 页面加载后自动在控制台输出提示
console.log('📊 SM-2 调试命令已就绪：');
console.log('  showSM2()        - 查看所有词的 SM-2 数据');
console.log('  showTodayReview() - 查看今天待复习的词');
console.log('  showStats()      - 查看学习统计');

/**
 * 在页面弹窗中查看所有词的 SM-2 数据
 * 点击统计区的 📊 按钮即可查看
 */
function showSM2() {
    const data = loadSM2Data();
    const entries = Object.entries(data);
    if (entries.length === 0) {
        alert('暂无 SM-2 数据，请先学习或练习几个单词。');
        return;
    }

    // 构建弹窗 HTML
    let html = `<div style="position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.5);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;" onclick="this.remove()">
        <div style="background:#fff;border-radius:16px;max-width:600px;width:100%;max-height:80vh;overflow-y:auto;padding:20px;" onclick="event.stopPropagation()">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
                <h3 style="margin:0;font-size:18px;">📊 SM-2 数据（共 ${entries.length} 个词）</h3>
                <button style="border:none;background:#f0f0f0;border-radius:50%;width:32px;height:32px;font-size:18px;cursor:pointer;" onclick="this.closest('div[style]').remove()">✕</button>
            </div>
            <table style="width:100%;border-collapse:collapse;font-size:13px;">
                <thead><tr style="background:#f5f5f5;">
                    <th style="padding:8px 6px;text-align:left;border-bottom:1px solid #eee;">单词</th>
                    <th style="padding:8px 6px;text-align:center;border-bottom:1px solid #eee;">轻松度</th>
                    <th style="padding:8px 6px;text-align:center;border-bottom:1px solid #eee;">间隔</th>
                    <th style="padding:8px 6px;text-align:center;border-bottom:1px solid #eee;">连续</th>
                    <th style="padding:8px 6px;text-align:center;border-bottom:1px solid #eee;">下次复习</th>
                    <th style="padding:8px 6px;text-align:center;border-bottom:1px solid #eee;">✅</th>
                    <th style="padding:8px 6px;text-align:center;border-bottom:1px solid #eee;">❌</th>
                </tr></thead>
                <tbody>`;

    // 按下次复习日期排序
    const sorted = entries.sort((a, b) => a[1].nextReview.localeCompare(b[1].nextReview));
    for (const [id, item] of sorted) {
        const word = wordData.find(w => w.id === id);
        const wordText = word ? word.word : '(未知)';
        const cnText = word ? word.meaning_cn : '';
        const today = formatDate(new Date());
        const isOverdue = item.nextReview && item.nextReview <= today;
        const rowBg = isOverdue ? 'style="background:#fff3f3;"' : '';
        html += `<tr ${rowBg}>
            <td style="padding:8px 6px;border-bottom:1px solid #f0f0f0;direction:rtl;font-family:'Traditional Arabic',serif;font-size:16px;">${wordText}<br><span style="font-size:11px;color:#999;direction:ltr;">${cnText}</span></td>
            <td style="padding:8px 6px;text-align:center;border-bottom:1px solid #f0f0f0;">${item.easiness.toFixed(2)}</td>
            <td style="padding:8px 6px;text-align:center;border-bottom:1px solid #f0f0f0;">${item.interval}天</td>
            <td style="padding:8px 6px;text-align:center;border-bottom:1px solid #f0f0f0;">${item.repetitions}次</td>
            <td style="padding:8px 6px;text-align:center;border-bottom:1px solid #f0f0f0;${isOverdue ? 'color:#e74c3c;font-weight:600;' : ''}">${item.nextReview}</td>
            <td style="padding:8px 6px;text-align:center;border-bottom:1px solid #f0f0f0;">${item.correctCount || 0}</td>
            <td style="padding:8px 6px;text-align:center;border-bottom:1px solid #f0f0f0;">${item.wrongCount || 0}</td>
        </tr>`;
    }

    html += `</tbody></table>
            <div style="margin-top:12px;font-size:12px;color:#999;text-align:center;">
                红色行 = 已逾期待复习 · 点击空白处关闭
            </div>
        </div>
    </div>`;

    // 添加到页面
    const div = document.createElement('div');
    div.innerHTML = html;
    document.body.appendChild(div);

    // 同时在控制台输出
    console.table(sorted.map(([id, item]) => {
        const word = wordData.find(w => w.id === id);
        return {
            单词: word ? word.word : '',
            中文: word ? word.meaning_cn : '',
            轻松度: item.easiness.toFixed(2),
            间隔: item.interval + '天',
            连续正确: item.repetitions,
            下次复习: item.nextReview,
            正确: item.correctCount || 0,
            错误: item.wrongCount || 0
        };
    }));
}

/**
 * 在控制台查看今天待复习的词
 */
function showTodayReview() {
    const ids = getTodayReviewIds();
    const table = ids.map(id => {
        const word = wordData.find(w => w.id === id);
        const item = getSM2Item(id);
        return {
            ID: id,
            单词: word ? word.word : '(未知)',
            中文: word ? word.meaning_cn : '',
            轻松度: item.easiness.toFixed(2),
            间隔天数: item.interval,
            连续正确: item.repetitions
        };
    });
    console.table(table);
    console.log(`今天待复习: ${table.length} 个词`);
    return table;
}

/**
 * 在控制台查看学习统计
 */
function showStats() {
    const stats = getStats();
    console.log('=== 学习统计 ===');
    console.log(`总复习次数: ${stats.totalReviews}`);
    console.log(`今日复习: ${stats.todayReviews}`);
    console.log(`连续天数: ${stats.streakDays}`);
    console.log(`上次学习: ${stats.lastDate}`);
    return stats;
}
