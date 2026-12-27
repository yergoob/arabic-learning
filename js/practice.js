/**
 * practice.js - 练习模式（选择题 + 匹配题）
 * 使用 SM-2 算法自动评分
 */

// ==================== 状态 ====================

let practiceState = {
    mode: 'choice',       // 'choice' | 'match'
    type: 'ar2cn',        // 'ar2cn' | 'cn2ar'
    questions: [],        // 当前题目列表
    currentQ: 0,          // 当前题号
    totalQ: 0,            // 总题数
    correctQ: 0,          // 答对数
    startTime: 0,         // 当前题开始时间
    isFinished: false,
    matchPairs: [],       // 匹配题配对数据
    matchSelectedLeft: null,  // 匹配题左侧选中
    matchSelectedRight: null, // 匹配题右侧选中
    matchCorrectCount: 0,
    matchTotalPairs: 0,
};

// ==================== 选择题 ====================

/**
 * 生成选择题
 * @param {number} count - 题目数量
 * @param {string} type - 'ar2cn' 看阿文选中文 | 'cn2ar' 看中文选阿文
 * @returns {Array} 题目数组
 */
function generateChoiceQuestions(count = 10, type = 'ar2cn') {
    const questions = [];
    const todayIds = getTodayReviewIds();
    const allIds = wordData.map(w => w.id);

    // 优先从待复习词中出题
    let pool = todayIds.length > 0 ? todayIds : allIds;
    // 打乱
    pool = shuffleArray([...pool]);

    for (let i = 0; i < Math.min(count, pool.length); i++) {
        const wordId = pool[i];
        const word = wordData.find(w => w.id === wordId);
        if (!word) continue;

        // 生成干扰项
        const distractors = generateDistractors(wordId, 3);
        // ar2cn: 题目是阿文，选项是中文（正确答案的中文 + 干扰项的中文）
        // cn2ar: 题目是中文，选项是阿文（正确答案的阿文 + 干扰项的阿文）
        const options = shuffleArray([
            { text: type === 'ar2cn' ? word.meaning_cn : (word.word_diac || word.word), correct: true },
            ...distractors.map(d => ({
                text: type === 'ar2cn' ? d.meaning_cn : (d.word_diac || d.word),
                correct: false
            }))
        ]);

        questions.push({
            wordId: word.id,
            question: type === 'ar2cn'
                ? (word.word_diac || word.word)
                : (word.meaning_cn || ''),
            answer: type === 'ar2cn'
                ? (word.meaning_cn || '')
                : (word.word_diac || word.word),
            options,
            type,
            word
        });
    }
    return questions;
}

/**
 * 生成干扰项（从其他词中随机选）
 * @param {string} correctId - 正确答案的 ID
 * @param {number} count - 干扰项数量
 * @returns {Array} 干扰项词汇对象数组
 */
function generateDistractors(correctId, count) {
    const others = wordData.filter(w => w.id !== correctId);
    const shuffled = shuffleArray(others);
    return shuffled.slice(0, count);
}

/**
 * 提交选择题答案
 * @param {number} selectedIndex - 用户选择的选项索引
 * @returns {Object} { correct, quality, correctText }
 */
function submitChoiceAnswer(selectedIndex) {
    // mixed 模式下 questions 只有 1 个元素，始终取 [0]
    const q = practiceState.questions[0];
    if (!q) return { correct: false };

    const elapsed = Date.now() - practiceState.startTime;
    const selected = q.options[selectedIndex];
    const isCorrect = selected && selected.correct;

    // 自动更新 SM-2
    autoUpdateSM2(q.wordId, isCorrect, elapsed);

    if (isCorrect) practiceState.correctQ++;

    return {
        correct: isCorrect,
        correctText: q.answer,
        quality: calcQuality(isCorrect, elapsed)
    };
}

/**
 * 下一题
 * @returns {boolean} 是否还有下一题
 */
function nextChoiceQuestion() {
    practiceState.currentQ++;
    if (practiceState.currentQ >= practiceState.questions.length) {
        practiceState.isFinished = true;
        return false;
    }
    practiceState.startTime = Date.now();
    return true;
}

// ==================== 匹配题 ====================

/**
 * 生成匹配题
 * @param {number} pairCount - 配对数量（4-6对）
 * @returns {Object} { leftItems, rightItems, pairs, leftLabel, rightLabel }
 */
function generateMatchQuestions(pairCount = 4, forceArLeft) {
    const todayIds = getTodayReviewIds();
    const allIds = wordData.map(w => w.id);
    let pool = todayIds.length > 0 ? todayIds : allIds;
    pool = shuffleArray([...pool]);

    const count = Math.min(pairCount, pool.length);
    const pairs = [];
    const usedIds = new Set();

    for (let i = 0; i < count; i++) {
        const wordId = pool[i];
        const word = wordData.find(w => w.id === wordId);
        if (!word || usedIds.has(wordId)) continue;
        usedIds.add(wordId);
        pairs.push({
            wordId: word.id,
            ar: word.word_diac || word.word,
            cn: word.meaning_cn || '',
            matched: false
        });
    }

    // 决定左右方向：forceArLeft 指定则使用指定值，否则随机
    const arLeft = forceArLeft !== undefined ? forceArLeft : Math.random() < 0.5;
    const leftLabel = arLeft ? '阿拉伯语' : '中文';
    const rightLabel = arLeft ? '中文' : '阿拉伯语';

    // 左右两侧分别独立打乱，确保顺序完全随机
    const leftItems = shuffleArray(pairs.map(p => ({
        wordId: p.wordId,
        text: arLeft ? p.ar : p.cn,
        isAr: arLeft
    })));
    // 先打乱 pairs 副本再生成右侧，使左右对应关系更随机
    const shuffledPairs = shuffleArray([...pairs]);
    const rightItems = shuffleArray(shuffledPairs.map(p => ({
        wordId: p.wordId,
        text: arLeft ? p.cn : p.ar,
        isAr: !arLeft
    })));

    return { leftItems, rightItems, pairs, leftLabel, rightLabel, arLeft };
}

/**
 * 检查匹配题的一对是否匹配
 * @param {string} leftWordId
 * @param {string} rightWordId
 * @returns {boolean}
 */
function checkMatchPair(leftWordId, rightWordId) {
    return leftWordId === rightWordId;
}

/**
 * 提交匹配题结果（全部完成后调用）
 */
function submitMatchResults() {
    const pairs = practiceState.matchPairs;
    for (const pair of pairs) {
        if (pair.matched) {
            // 答对，假设中等速度（3秒）
            autoUpdateSM2(pair.wordId, true, 3000);
        } else {
            // 未匹配上，算答错
            autoUpdateSM2(pair.wordId, false, 0);
        }
    }
    if (practiceState.mixedQuestions) {
        const matchRound = practiceState.mixedQuestions[practiceState.currentQ];
        if (matchRound) matchRound._completed = true;
    }
}

// ==================== 工具函数 ====================

/**
 * 打乱数组（Fisher-Yates）
 * @param {Array} arr
 * @returns {Array}
 */
function shuffleArray(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

/**
 * 开始选择题练习
 * @param {number} count - 题数
 * @param {string} type - 'ar2cn' | 'cn2ar'
 */
function startChoicePractice(count = 10, type = 'ar2cn') {
    practiceState.mode = 'choice';
    practiceState.type = type;
    practiceState.questions = generateChoiceQuestions(count, type);
    practiceState.currentQ = 0;
    practiceState.totalQ = practiceState.questions.length;
    practiceState.correctQ = 0;
    practiceState.isFinished = false;
    practiceState.startTime = Date.now();
}

/**
 * 开始匹配题练习
 * @param {number} pairCount - 配对数
 */
function startMatchPractice(pairCount = 4) {
    const { leftItems, rightItems, pairs, leftLabel, rightLabel } = generateMatchQuestions(pairCount);
    practiceState.mode = 'match';
    practiceState.matchPairs = pairs;
    practiceState._matchLeftItems = leftItems;
    practiceState._matchRightItems = rightItems;
    practiceState._matchLeftLabel = leftLabel;
    practiceState._matchRightLabel = rightLabel;
    practiceState.matchSelectedLeft = null;
    practiceState.matchSelectedRight = null;
    practiceState.matchCorrectCount = 0;
    practiceState.matchTotalPairs = pairs.length;
    practiceState.isFinished = false;
    practiceState.startTime = Date.now();
    return { leftItems, rightItems, pairs };
}

// ==================== 混合练习（四种题型混合出题） ====================

/**
 * 开始混合练习 - 四种小题型混合出题：
 * 1. ar2cn 选择题（看阿文选中文）
 * 2. cn2ar 选择题（看中文选阿文）
 * 3. 匹配题（左阿右中）
 * 4. 匹配题（左中右阿）
 * 
 * 每种题型约 2-3 道/对，共 10 道题
 * @param {number} totalCount - 总题数
 */
function startMixedPractice(totalCount = 10) {
    // 出题策略：
    // - ar2cn 选择题 4 道
    // - cn2ar 选择题 4 道
    // - 匹配题 1 轮（4对，随机左阿右中或左中右阿）
    // 选择题共 8 道，匹配题 1 轮，总计 9 个 round
    // 匹配题出现概率约 11%

    const allQuestions = [];

    const choiceCount = Math.ceil((totalCount - 1) / 2);
    const ar2cnQs = generateChoiceQuestions(choiceCount, 'ar2cn');
    ar2cnQs.forEach(q => { q._roundType = 'choice'; allQuestions.push(q); });

    const cn2arQs = generateChoiceQuestions(Math.max(0, totalCount - 1 - ar2cnQs.length), 'cn2ar');
    cn2arQs.forEach(q => { q._roundType = 'choice'; allQuestions.push(q); });

    // 随机生成 1 轮匹配题（4对），随机左右方向
    if (totalCount > 0) {
        const arLeft = Math.random() < 0.5;
        const matchRound = generateMatchQuestions(4, arLeft);
        matchRound._roundType = 'match';
        // _completed 仅表示整轮已经结算，避免结果页重复计数。
        matchRound._completed = false;
        allQuestions.push(matchRound);
    }

    // 打乱所有 round 的顺序
    shuffleArray(allQuestions);

    // 保存到 practiceState
    practiceState.mode = 'mixed';
    practiceState.mixedQuestions = allQuestions;
    practiceState.currentQ = 0;
    practiceState.totalQ = allQuestions.length;
    practiceState.correctQ = 0;
    practiceState.isFinished = false;
    practiceState.startTime = Date.now();
}
