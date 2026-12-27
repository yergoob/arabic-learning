/**
 * word.js - 背词功能（学习模式 + 练习模式）
 * 学习模式：卡片浏览 + SM-2 自动评分
 * 练习模式：选择题 + 匹配题
 */

// ==================== 学习模式状态 ====================

let currentAudio = null;
let wordIndex = 0;
let wordMeaningVisible = false;

// 学习队列：根据 SM-2 数据生成的随机词序
let studyQueue = [];       // 学习队列中的词 ID 列表
let studyQueueIndex = 0;   // 当前在队列中的位置

/**
 * 生成学习队列：优先待复习词，再补充新词，打乱顺序
 * @param {number} count - 队列长度
 */
function generateStudyQueue(count = 50) {
    const todayIds = getTodayReviewIds();
    const allIds = wordData.map(w => w.id);
    const newIds = getNewWordIds(allIds);

    // 优先待复习词，再补充新词
    const queue = [...todayIds];
    const remaining = count - queue.length;
    if (remaining > 0) {
        // 从新词中补充，排除已在队列中的
        const available = newIds.filter(id => !queue.includes(id));
        queue.push(...shuffleArray(available).slice(0, remaining));
    }

    // 如果还不够，从所有词中补充
    if (queue.length < count) {
        const more = allIds.filter(id => !queue.includes(id));
        queue.push(...shuffleArray(more).slice(0, count - queue.length));
    }

    studyQueue = shuffleArray(queue);
    studyQueueIndex = 0;
    wordIndex = wordData.findIndex(w => w.id === studyQueue[0]);
    if (wordIndex === -1) wordIndex = 0;
}

// ==================== 通用 ====================

/**
 * HTML 转义，防止 XSS
 * @param {string} str
 * @returns {string}
 */
function escapeHtml(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

function goHome() {
    stopAudio();
    window.parent.goHome();
}

function stopAudio() {
    if (currentAudio) {
        currentAudio.pause();
        currentAudio.currentTime = 0;
        currentAudio = null;
    }
}

function speakWord(text) {
    if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = 'ar-SA';
        u.rate = 0.8;
        window.speechSynthesis.speak(u);
    }
}

function playAudio(index, callback) {
    if (!wordData[index]) {
        if (callback) callback();
        return;
    }
    stopAudio();
    const word = wordData[index];
    const voiceId = getRandomVoiceId();
    const audioPath = getAudioPath(word.id, voiceId);
    const audio = new Audio(audioPath);
    currentAudio = audio;
    let settled = false;
    const finish = ok => {
        if (settled) return;
        settled = true;
        if (!ok) speakWord(word.word);
        if (callback) callback();
    };
    audio.addEventListener('ended', () => finish(true), { once: true });
    audio.addEventListener('error', () => finish(false), { once: true });
    const playback = audio.play();
    if (playback) playback.catch(() => finish(false));
}

// ==================== 学习模式 ====================

function showWord(index) {
    if (!wordData.length || index < 0 || index >= wordData.length) return;
    const word = wordData[index];
    document.getElementById('card-word').textContent = word.word;
    document.getElementById('card-diac').textContent = word.word_diac || '';
    document.getElementById('card-translit').textContent = word.translit || '';
    const meaningEl = document.getElementById('card-meaning');
    meaningEl.textContent = word.meaning_cn;
    const examplesEl = document.getElementById('card-examples');
    examplesEl.innerHTML = buildExamplesHTML(word);
    document.getElementById('word-counter').textContent = `${index + 1}/${totalWords}`;
    const inlineBtn = document.querySelector('#study-actions-inline .action-btn-inline:first-child');
    if (inlineBtn) inlineBtn.textContent = wordMeaningVisible ? '隐藏释义' : '显示释义';
    // 根据当前状态保持释义显示或隐藏
    if (wordMeaningVisible) {
        meaningEl.style.display = 'block';
        if (examplesEl.innerHTML.trim()) examplesEl.style.display = 'block';
        else examplesEl.style.display = 'none';
    } else {
        meaningEl.style.display = 'none';
        examplesEl.style.display = 'none';
    }
    // 卡片出现时自动播放音频
    playAudio(index);
}

function buildExamplesHTML(word) {
    let html = '';
    if (word.example_ar_1 && word.example_en_1) {
        html += `<div class="example-item"><div class="example-ar">${word.example_ar_1}</div><div class="example-en">${word.example_en_1}</div></div>`;
    }
    if (word.example_ar_2 && word.example_en_2) {
        html += `<div class="example-item"><div class="example-ar">${word.example_ar_2}</div><div class="example-en">${word.example_en_2}</div></div>`;
    }
    return html;
}

function toggleMeaning() {
    const meaningEl = document.getElementById('card-meaning');
    const examplesEl = document.getElementById('card-examples');
    const btn = document.querySelector('#study-actions-inline .action-btn-inline:first-child');
    wordMeaningVisible = !wordMeaningVisible;
    if (wordMeaningVisible) {
        meaningEl.style.display = 'block';
        if (examplesEl.innerHTML.trim()) examplesEl.style.display = 'block';
        btn.textContent = '隐藏释义';
    } else {
        meaningEl.style.display = 'none';
        examplesEl.style.display = 'none';
        btn.textContent = '显示释义';
    }
}

function playWordAudio() {
    playAudio(wordIndex);
}

/**
 * 通过 wordId 播放音频（用于练习界面）
 * @param {string} wordId
 */
function playWordIdAudio(wordId) {
    const idx = wordData.findIndex(w => w.id === wordId);
    if (idx !== -1) playAudio(idx);
}

function prevWord() {
    if (studyQueueIndex > 0) {
        studyQueueIndex--;
        wordIndex = wordData.findIndex(w => w.id === studyQueue[studyQueueIndex]);
        if (wordIndex === -1) wordIndex = 0;
        showWord(wordIndex);
    }
}

function nextWord() {
    if (studyQueueIndex < studyQueue.length - 1) {
        studyQueueIndex++;
        wordIndex = wordData.findIndex(w => w.id === studyQueue[studyQueueIndex]);
        if (wordIndex === -1) wordIndex = 0;
        showWord(wordIndex);
    } else {
        // 队列用完了，重新生成
        generateStudyQueue(50);
        wordIndex = wordData.findIndex(w => w.id === studyQueue[0]);
        if (wordIndex === -1) wordIndex = 0;
        showWord(wordIndex);
    }
}

// ==================== 模式切换 ====================

let currentMode = 'study';

function switchMode(mode) {
    currentMode = mode;
    // 更新 tab 高亮
    document.querySelectorAll('.practice-tab').forEach(t => t.classList.remove('active'));
    document.querySelector(`.practice-tab[data-mode="${mode}"]`).classList.add('active');

    // 显示/隐藏对应区域
    const studyEl = document.getElementById('study-mode');
    const practiceEl = document.getElementById('practice-mode');
    const progressEl = document.getElementById('practice-progress');
    const inlineActions = document.getElementById('study-actions-inline');
    const statsEl = document.getElementById('practice-stats');
    if (!studyEl || !practiceEl || !progressEl || !statsEl) return;

    statsEl.style.display = mode === 'study' ? 'flex' : 'none';
    if (mode === 'study') {
        studyEl.style.display = 'flex';
        practiceEl.style.display = 'none';
        progressEl.style.display = 'none';
        if (inlineActions) inlineActions.style.display = 'flex';
        stopAudio();
        generateStudyQueue(50);
        showWord(wordIndex);
        updateStatsDisplay();
    } else {
        studyEl.style.display = 'none';
        practiceEl.style.display = 'flex';
        if (inlineActions) inlineActions.style.display = 'none';
        startMixedPractice(10);
        practiceState.startTime = Date.now();
        renderMixedQuestion();
    }
}

// ==================== 混合练习 UI（四种题型混合渲染） ====================

function renderMixedQuestion() {
    const state = practiceState;
    if (state.isFinished || state.currentQ >= state.totalQ) {
        renderPracticeResult();
        return;
    }

    const q = state.mixedQuestions[state.currentQ];
    if (!q) {
        renderPracticeResult();
        return;
    }

    // 更新进度
    const progressEl = document.getElementById('practice-progress');
    progressEl.style.display = 'flex';
    document.getElementById('practice-progress-fill').style.width =
        `${(state.currentQ / state.totalQ) * 100}%`;
    document.getElementById('practice-progress-text').textContent =
        `${state.currentQ + 1}/${state.totalQ}`;

    if (q._roundType === 'choice') {
        // 选择题：临时设置 state.questions 供 submitChoiceAnswer 使用
        state.questions = [q];
        state.totalQ = state.mixedQuestions.length;
        renderChoiceQuestion();
    } else if (q._roundType === 'match') {
        // 匹配题：临时设置 state 的匹配数据
        state.matchPairs = q.pairs;
        state._matchLeftItems = q.leftItems;
        state._matchRightItems = q.rightItems;
        state._matchLeftLabel = q.leftLabel;
        state._matchRightLabel = q.rightLabel;
        state.matchSelectedLeft = null;
        state.matchSelectedRight = null;
        state.matchCorrectCount = 0;
        state.matchTotalPairs = q.pairs.length;
        renderMatchQuestion();
    }
}

function onMixedNext() {
    const state = practiceState;
    state.currentQ++;
    if (state.currentQ >= state.totalQ) {
        state.isFinished = true;
        renderPracticeResult();
    } else {
        state.startTime = Date.now();
        renderMixedQuestion();
    }
}

// ==================== 选择题 UI ====================

function renderChoiceQuestion() {
    const container = document.getElementById('practice-container');
    const state = practiceState;

    if (state.isFinished) {
        renderPracticeResult();
        return;
    }

    // mixed 模式下 questions 只有 1 个元素，始终取 [0]
    const q = state.questions[0];
    if (!q) { renderPracticeResult(); return; }

    // 更新进度（使用 mixed 模式的 currentQ）
    document.getElementById('practice-progress-fill').style.width =
        `${(state.currentQ / state.totalQ) * 100}%`;
    document.getElementById('practice-progress-text').textContent =
        `${state.currentQ + 1}/${state.totalQ}`;

    const isAr2Cn = q.type === 'ar2cn';
    let html = `
        <div class="choice-question">
            <div class="choice-question-label">${isAr2Cn ? '请选择对应的中文' : '请选择对应的阿拉伯语'}</div>
            <div class="choice-question-text ${isAr2Cn ? '' : 'cn'}">${escapeHtml(q.question)}</div>
        </div>
        <div class="choice-options" id="choice-options">
    `;

    q.options.forEach((opt, idx) => {
        const isCn = isAr2Cn; // ar2cn时选项是中文，cn2ar时选项是阿文
        // 阿拉伯文选项点击时发音
        const onClick = isCn
            ? `onChoiceSelect(${idx})`
            : `playWordIdAudio('${q.wordId}');onChoiceSelect(${idx})`;
        html += `<div class="choice-option ${isCn ? 'cn' : ''}" data-index="${idx}" onclick="${onClick}">${escapeHtml(opt.text)}</div>`;
    });

    html += `</div>
        <button class="choice-next-btn" id="choice-next-btn" onclick="onChoiceNext()">下一题 →</button>`;

    container.innerHTML = html;

    // 如果题目是阿文（ar2cn），自动播放音频
    if (isAr2Cn) {
        playWordIdAudio(q.wordId);
    }
}

function onChoiceSelect(index) {
    const options = document.querySelectorAll('.choice-option');
    if (options[0]?.classList.contains('disabled')) return; // 已作答

    const result = submitChoiceAnswer(index);
    // mixed 模式下 questions 只有 1 个元素
    const q = practiceState.questions[0];

    // 禁用所有选项
    options.forEach(o => o.classList.add('disabled'));

    // 标记正确/错误
    options.forEach((o, i) => {
        if (q.options[i].correct) {
            o.classList.add('correct');
        }
    });

    if (!result.correct) {
        options[index].classList.add('wrong');
    }

    // 显示下一题按钮
    document.getElementById('choice-next-btn').classList.add('show');
}

function onChoiceNext() {
    // 在 mixed 模式下，选择题是 mixedQuestions 的一部分
    // 直接调用 onMixedNext 进入下一题
    onMixedNext();
}

// ==================== 匹配题 UI ====================

function renderMatchQuestion() {
    const container = document.getElementById('practice-container');
    const state = practiceState;

    const leftItems = state._matchLeftItems;
    const rightItems = state._matchRightItems;

    if (!leftItems || !rightItems) {
        container.innerHTML = '<div style="text-align:center;padding:40px;color:#999;">出题失败，请重试</div>';
        return;
    }

    // label 也有可能为空，给默认值
    const leftLabel = state._matchLeftLabel || '左列';
    const rightLabel = state._matchRightLabel || '右列';

    let html = `
        <div style="text-align:center;font-size:14px;color:#999;margin-bottom:16px;">
            点击左侧，再点击右侧进行配对
        </div>
        <div class="match-container">
            <div class="match-column">
                <div class="match-column-label">${leftLabel}</div>
    `;

    leftItems.forEach(item => {
        const arClass = item.isAr ? ' ar' : '';
        // 阿拉伯文点击时发音
        const onClick = item.isAr
            ? `playWordIdAudio('${item.wordId}');onMatchSelect(this,'left')`
            : `onMatchSelect(this,'left')`;
        html += `<div class="match-item${arClass}" data-side="left" data-wordid="${item.wordId}" onclick="${onClick}">${escapeHtml(item.text)}</div>`;
    });

    html += `</div><div class="match-column">
                <div class="match-column-label">${rightLabel}</div>
    `;

    rightItems.forEach(item => {
        const arClass = item.isAr ? ' ar' : '';
        // 阿拉伯文点击时发音
        const onClick = item.isAr
            ? `playWordIdAudio('${item.wordId}');onMatchSelect(this,'right')`
            : `onMatchSelect(this,'right')`;
        html += `<div class="match-item${arClass}" data-side="right" data-wordid="${item.wordId}" onclick="${onClick}">${escapeHtml(item.text)}</div>`;
    });

    html += `</div></div>
        <button class="match-check-btn" id="match-check-btn" onclick="onMatchCheck()" style="display:none;">检查答案</button>`;

    container.innerHTML = html;
}

function onMatchSelect(el, side) {
    const state = practiceState;
    if (el.classList.contains('matched')) return;

    if (side === 'left') {
        // 取消之前的左侧选中
        if (state.matchSelectedLeft) {
            state.matchSelectedLeft.classList.remove('selected');
        }
        el.classList.add('selected');
        state.matchSelectedLeft = el;
    } else {
        // 取消之前的右侧选中
        if (state.matchSelectedRight) {
            state.matchSelectedRight.classList.remove('selected');
        }
        el.classList.add('selected');
        state.matchSelectedRight = el;
    }

    // 如果左右都选中了，检查匹配
    if (state.matchSelectedLeft && state.matchSelectedRight) {
        const leftId = state.matchSelectedLeft.dataset.wordid;
        const rightId = state.matchSelectedRight.dataset.wordid;

        if (checkMatchPair(leftId, rightId)) {
            // 匹配成功
            state.matchSelectedLeft.classList.remove('selected');
            state.matchSelectedRight.classList.remove('selected');
            state.matchSelectedLeft.classList.add('matched');
            state.matchSelectedRight.classList.add('matched');
            state.matchCorrectCount++;
            state.matchSelectedLeft = null;
            state.matchSelectedRight = null;

            // 标记 pair 为已匹配
            const pair = state.matchPairs.find(p => p.wordId === leftId);
            if (pair) pair.matched = true;

            // 最后一次匹配完成后再提交，避免 setTimeout 返回结果页时混入其他状态
            if (state.matchCorrectCount >= state.matchTotalPairs) {
                submitMatchResults();
                if (state.matchCorrectCount === state.matchTotalPairs) {
                    state.matchAllMatched = true;
                    setTimeout(() => {
                        if (practiceState === state && state.matchAllMatched) onMixedNext();
                    }, 500);
                }
            }
        } else {
            // 匹配失败
            const leftEl = state.matchSelectedLeft;
            const rightEl = state.matchSelectedRight;
            leftEl.classList.remove('selected');
            rightEl.classList.remove('selected');
            leftEl.classList.add('wrong');
            rightEl.classList.add('wrong');
            state.matchSelectedLeft = null;
            state.matchSelectedRight = null;

            setTimeout(() => {
                leftEl.classList.remove('wrong');
                rightEl.classList.remove('wrong');
            }, 500);
        }
    }
}

function onMatchCheck() {
    // 手动检查模式（备用）
}

// ==================== 结果页 ====================

function renderPracticeResult() {
    const container = document.getElementById('practice-container');
    const state = practiceState;
    const progressEl = document.getElementById('practice-progress');
    progressEl.style.display = 'none';

    const total = state.totalQ || state.matchTotalPairs;
    const matchRounds = (state.mixedQuestions || []).filter(q => q._roundType === 'match' && q._completed).length;
    const matchCredit = Math.round(
        (state.matchCorrectCount || 0) / Math.max(1, state.matchTotalPairs || 1) * matchRounds
    );
    const correct = (state.correctQ || 0) + matchCredit;
    const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
    let icon = '🎉';
    if (pct < 50) icon = '😅';
    else if (pct < 80) icon = '👍';
    else if (pct < 100) icon = '🌟';

    const stats = getStats();

    container.innerHTML = `
        <div class="practice-result">
            <div class="practice-result-icon">${icon}</div>
            <div class="practice-result-title">练习完成！</div>
            <div class="practice-result-score">${correct}/${total}</div>
            <div class="practice-result-detail">正确率 ${pct}% · 累计复习 ${stats.totalReviews} 次</div>
            <div>
                <button class="practice-result-btn" onclick="retryPractice()">🔄 再来一次</button>
                <button class="practice-result-btn outline" onclick="switchMode('study')">📖 返回学习</button>
            </div>
        </div>
    `;
}

function retryPractice() {
    startMixedPractice(10);
    renderMixedQuestion();
}

// ==================== 统计更新 ====================

function updateStatsDisplay() {
    const allIds = wordData.map(w => w.id);
    const summary = getLearningSummary(allIds);
    const stats = getStats();
    const todayCount = getTodayReviewCount();

    document.getElementById('stat-today').textContent = stats.todayReviews || 0;
    document.getElementById('stat-review').textContent = todayCount;
    document.getElementById('stat-learned').textContent = summary.learned;
    document.getElementById('stat-streak').textContent = stats.streakDays || 0;
}

// ==================== 键盘快捷键 ====================

document.addEventListener('keydown', (e) => {
    if (currentMode !== 'study') return;
    switch (e.key) {
        case 'ArrowLeft': prevWord(); e.preventDefault(); break;
        case 'ArrowRight': nextWord(); e.preventDefault(); break;
        case ' ': toggleMeaning(); e.preventDefault(); break;
        case 'Enter': playWordAudio(); e.preventDefault(); break;
    }
});

document.addEventListener('keydown', e => {
    if (currentMode === 'practice' && [' ', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
    }
});

// 触摸滑动 - 仅在卡片区域触发
let touchStartX = 0;
let touchStartY = 0;
document.getElementById('word-card')?.addEventListener('touchstart', (e) => {
    if (currentMode !== 'study') return;
    touchStartX = e.changedTouches[0].screenX;
    touchStartY = e.changedTouches[0].screenY;
}, { passive: true });
document.getElementById('word-card')?.addEventListener('touchend', (e) => {
    if (currentMode !== 'study') return;
    const dx = e.changedTouches[0].screenX - touchStartX;
    const dy = e.changedTouches[0].screenY - touchStartY;
    // 仅当水平滑动距离大于垂直滑动距离（排除上下滚动误触），且水平距离超过阈值
    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 50) {
        dx < 0 ? nextWord() : prevWord();
    }
}, { passive: true });

// ==================== 计时器 ====================

let wordTimerStartTime = null;
let wordTimerInterval = null;

function startWordTimer() {
    wordTimerStartTime = Date.now();
    updateWordTimer();
    wordTimerInterval = setInterval(updateWordTimer, 1000);
}

function updateWordTimer() {
    if (!wordTimerStartTime) return;
    const elapsed = Math.floor((Date.now() - wordTimerStartTime) / 1000);
    const m = String(Math.floor(elapsed / 60)).padStart(2, '0');
    const s = String(elapsed % 60).padStart(2, '0');
    const el = document.getElementById('word-timer');
    if (el) el.textContent = `${m}:${s}`;
}

function stopWordTimer() {
    if (wordTimerInterval) { clearInterval(wordTimerInterval); wordTimerInterval = null; }
}

// ==================== 初始化 ====================

document.addEventListener('DOMContentLoaded', async () => {
    await loadWordData();
    if (wordData.length > 0) {
        generateStudyQueue(50);
        showWord(wordIndex);
        updateStatsDisplay();
        startWordTimer();
    }
});
