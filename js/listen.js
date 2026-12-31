/**
 * listen.js - 听播功能
 * 多行列表展示，每行显示 word_diac / meaning_cn / meaning_en
 * 移动端兼容：全局单一 Audio 实例 + 智能预加载 + 用户手势激活
 */

// ==================== 全局状态 ====================

// 用于手势激活的静音 Audio（src 只在真实用户手势中设置，避免页面加载时请求占位路径）
const silentAudio = new Audio();
silentAudio.preload = 'auto';

let isPlayingAll = false;
let currentPlayIndex = -1;
let playTimer = null;
let playSequenceId = 0;
let selectedIndex = -1;
// 上次听播的位置（index + 列表滚动偏移），下次打开恢复到同一个单词，不自动播放
let savedListenState = (typeof window !== 'undefined' && window.__LISTEN_RESTORE) ? window.__LISTEN_RESTORE : null;
let repeatCount = 1;
let currentRepeat = 0;
let speedMultiplier = 1; // 1, 1.5, 2
const preloadedVoiceMap = new Map();
let audioActivated = false;
// 全局唯一 Audio 实例（移动端必须复用，避免创建多个 Audio 对象导致播放限制）
const globalAudio = new Audio();
globalAudio.preload = 'auto';
let currentPlayingAudio = null;

// ==================== 用户手势激活 ====================

function activateAudio() {
    if (audioActivated) return;
    audioActivated = true;
    try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        ctx.resume().catch(() => {});
    } catch (e) {}
    try {
        // silence.mp3 是内嵌的极短有效媒体；Audio.play() 是 iOS WebView 用户手势解锁的关键路径。
        silentAudio.src = getBasePath() + 'icon/silence.mp3';
        silentAudio.play().then(() => { silentAudio.pause(); silentAudio.currentTime = 0; }).catch(() => {});
    } catch (e) {}
}
document.addEventListener('click', activateAudio, { once: true });
document.addEventListener('touchstart', activateAudio, { once: true });

// ==================== 智能预加载 ====================

/**
 * 获取指定索引单词使用的音色（随机模式下每个单词固定一个音色）
 */
function getWordVoice(index) {
    const isRandom = document.querySelector('.voice-option.active')?.dataset.value === 'random';
    if (isRandom) {
        if (!preloadedVoiceMap.has(index)) {
            preloadedVoiceMap.set(index, getRandomVoiceId());
        }
        return preloadedVoiceMap.get(index);
    }
    return currentVoiceId;
}

function smartPreload(currentIdx) {
    // 只预加载当前索引及接下来的少量音频。按 voiceId + wordId 判断缓存，
    // 否则随机音色下 audioCache.has(w.id) 会漏判，并给每一项重复 fetch。
    const startIdx = Math.max(0, currentIdx);
    const endIdx = Math.min(currentIdx + 3, wordData.length);
    for (let i = startIdx; i < endIdx; i++) {
        const w = wordData[i];
        if (!w) continue;
        const voiceId = getWordVoice(i);
        if (audioCache.has(getAudioCacheKey(w.id, voiceId))) continue;
        getCachedAudioUrl(w.id, voiceId).catch(() => {});
    }
}

// ==================== 基础功能 ====================

function goHome() {
    persistListenState();
    stopAllPlayback();
    window.parent.goHome();
}

function stopAudio() {
    globalAudio.pause();
    globalAudio.currentTime = 0;
    globalAudio.onended = null;
    globalAudio.onerror = null;
    currentPlayingAudio = null;
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
}

function stopAllPlayback() {
    playSequenceId++;
    stopAudio();
    if (playTimer) { clearTimeout(playTimer); playTimer = null; }
    isPlayingAll = false;
    currentPlayIndex = -1;
    const btn = document.getElementById('btn-play-all');
    if (btn) {
        btn.textContent = '▶ 连续播放';
        btn.classList.remove('playing');
    }
    if (highlightedListenRow) {
        highlightedListenRow.classList.remove('playing');
        highlightedListenRow = null;
    }
}

function playAudio(index, voiceId, callback) {
    if (!wordData[index]) { if (callback) callback(); return; }
    const seqId = ++playSequenceId;
    const word = wordData[index];
    const finalVoiceId = voiceId || getWordVoice(index);
    stopAudio();
    // 连续播放时始终保留当前词及其预加载项的 Blob URL。
    trimAudioCache();
    // 从缓存获取 Blob URL（首次会 fetch 并缓存，后续直接使用内存中的 Blob URL）
    // 使用同步方式：如果已缓存直接获取，否则先异步加载再播放
    const cachedUrl = audioCache.get(getAudioCacheKey(word.id, finalVoiceId));
    const pending = cachedUrl || getCachedAudioUrl(word.id, finalVoiceId);
    Promise.resolve(pending).then(url => {
        if (seqId === playSequenceId) {
            _playWithUrl(word.id, url, seqId, callback);
        } else if (callback) {
            callback();
        }
    }).catch(error => {
        console.error('播放音频失败:', error);
        if (seqId === playSequenceId) speakWord(word.word);
        if (callback) callback();
    });
}

function _playWithUrl(wordId, url, seqId, callback) {
    // 复用全局唯一 Audio 实例，只更换 src，避免移动端创建多个 Audio 对象的限制
    globalAudio.src = url;
    globalAudio.load();
    if (globalAudio.readyState > 0) globalAudio.currentTime = 0;
    // 倍速对应的音频播放速度：1x→1, 1.5x→1, 1.75x→1, 2x→1.5, 3x→2
    const rateMap = { 1: 1, 1.5: 1, 1.75: 1, 2: 1.5, 3: 2 };
    globalAudio.playbackRate = rateMap[speedMultiplier] || 1;
    currentPlayingAudio = globalAudio;
    let called = false;
    const safe = () => {
        if (!called && seqId === playSequenceId) {
            called = true;
            currentPlayingAudio = null;
            if (callback) callback();
        }
    };
    globalAudio.onended = safe;
    globalAudio.onerror = () => {
        speakWord(wordData.find(w => w.id === wordId)?.word || '');
        safe();
    };
    const playback = globalAudio.play();
    if (playback) playback.catch(error => {
        console.warn('自动播放被阻止或音频不可用:', error?.name || error);
        safe();
    });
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

// ==================== 渲染列表 ====================

const LIST_PAGE_SIZE = 200;
let renderedListEnd = 0;

function appendListenRows(start, end) {
    const listEl = document.getElementById('listen-list');
    if (!listEl) return;
    const fragment = document.createDocumentFragment();
    const limit = Math.min(end, wordData.length);
    for (let i = start; i < limit; i++) {
        const w = wordData[i];
        const row = document.createElement('div');
        row.className = 'listen-row';
        row.dataset.index = String(i);
        row.innerHTML = `
            <div class="listen-row-index">${i + 1}</div>
            <div class="listen-row-content">
                <div class="listen-row-diac">${escapeHtml(w.word_diac || w.word)}</div>
                <div class="listen-row-meaning-cn">${escapeHtml(w.meaning_cn || '')}</div>
                <div class="listen-row-meaning-en">${escapeHtml(w.meaning_en || '')}</div>
            </div>
            <div class="listen-row-actions">
                <div class="listen-row-play">
                    <span class="listen-row-play-btn"></span>
                </div>
                <button class="listen-row-detail" title="查看详情">📖</button>
            </div>`;
        row.querySelector('.listen-row-play').addEventListener('click', () => {
            selectedIndex = i;
            highlightRow(i);
            playAudio(i);
        });
        row.querySelector('.listen-row-detail').addEventListener('click', () => showWordDetail(i));
        fragment.appendChild(row);
    }
    listEl.appendChild(fragment);
    renderedListEnd = limit;
    if (limit < wordData.length) {
        const more = document.createElement('div');
        more.className = 'listen-load-more';
        more.style.cssText = 'padding:16px;text-align:center;color:#999;font-size:13px;';
        more.textContent = '继续向下滚动加载更多';
        listEl.appendChild(more);
    }
}

function loadNextListenPage() {
    if (renderedListEnd >= wordData.length) return;
    const oldMore = document.querySelector('.listen-load-more');
    if (oldMore) oldMore.remove();
    appendListenRows(renderedListEnd, renderedListEnd + LIST_PAGE_SIZE);
}

function ensureListenIndexRendered(index) {
    if (index < renderedListEnd) return true;
    const oldMore = document.querySelector('.listen-load-more');
    if (oldMore) oldMore.remove();
    while (renderedListEnd <= index) {
        appendListenRows(renderedListEnd, renderedListEnd + LIST_PAGE_SIZE);
    }
    return index < renderedListEnd;
}

function renderListenList() {
    const listEl = document.getElementById('listen-list');
    if (!listEl || !wordData.length) return;
    document.getElementById('listen-counter').textContent = `${wordData.length} 词`;
    listEl.innerHTML = '';
    renderedListEnd = 0;
    appendListenRows(0, LIST_PAGE_SIZE);
    const wrap = document.querySelector('.listen-list-wrap');
    if (wrap && !wrap._listenScrollBound) {
        wrap._listenScrollBound = true;
        wrap.addEventListener('scroll', () => {
            if (wrap.scrollTop + wrap.clientHeight >= wrap.scrollHeight - 600) {
                loadNextListenPage();
            }
            schedulePersistListenState();
        }, { passive: true });
    }
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function clickListenRow(index) {
    if (isPlayingAll) stopAllPlayback();
    selectedIndex = index;
    highlightRow(index);
    playAudio(index);
}

let highlightedListenRow = null;

function highlightRow(index) {
    if (!ensureListenIndexRendered(index)) return;
    const row = document.querySelector(`.listen-row[data-index="${index}"]`);
    if (!row) return;
    if (highlightedListenRow && highlightedListenRow !== row) {
        highlightedListenRow.classList.remove('playing');
    }
    row.classList.add('playing');
    highlightedListenRow = row;
    // 只读取当前行附近的滚动状态，不在连续播放时反复测量整棵列表。
    if (row.nextElementSibling) {
        const wrap = row.closest('.listen-list-wrap');
        if (wrap) {
            // 使用滚动容器而不是 scrollIntoView，避免 8280 行列表触发布局/定位异常。
            const rowTop = row.offsetTop;
            const rowHeight = row.offsetHeight;
            const wrapScrollTop = wrap.scrollTop;
            const wrapHeight = wrap.clientHeight;
            if (rowTop < wrapScrollTop || rowTop + rowHeight > wrapScrollTop + wrapHeight) {
                wrap.scrollTop = rowTop - wrapHeight / 2 + rowHeight / 2;
            }
        }
    }
    schedulePersistListenState();
}

// ==================== 听播位置持久化 ====================

function isListenStateValid(state) {
    return !!state
        && Number.isInteger(state.index)
        && state.index >= 0
        && state.index < wordData.length
        && typeof state.scrollTop === 'number'
        && state.scrollTop >= 0;
}

function persistListenState() {
    try {
        let index = isPlayingAll ? currentPlayIndex : (selectedIndex >= 0 ? selectedIndex : -1);
        if (index < 0 && savedListenState && isListenStateValid(savedListenState)) {
            index = savedListenState.index;
        }
        if (index < 0) return;
        const wrap = document.querySelector('.listen-list-wrap');
        const scrollTop = wrap ? Math.max(0, wrap.scrollTop) : 0;
        localStorage.setItem('listen_state_v1', JSON.stringify({
            index: index,
            scrollTop: scrollTop
        }));
    } catch (e) {}
}

function schedulePersistListenState() {
    if (persistListenState._timer) clearTimeout(persistListenState._timer);
    persistListenState._timer = setTimeout(persistListenState, 200);
}

/**
 * 恢复上次听播位置：渲染到对应单词、滚动到上次位置、高亮但保持静音。
 * 用户点一下播放键就会从该词继续，不会打开页面就自动出声。
 */
function restoreListenState() {
    if (!isListenStateValid(savedListenState)) return;
    const index = savedListenState.index;
    ensureListenIndexRendered(index);
    const row = document.querySelector(`.listen-row[data-index="${index}"]`);
    if (row) {
        if (highlightedListenRow && highlightedListenRow !== row) {
            highlightedListenRow.classList.remove('playing');
        }
        row.classList.add('playing');
        highlightedListenRow = row;
    }
    selectedIndex = index;
    const wrap = document.querySelector('.listen-list-wrap');
    if (wrap) {
        const target = Math.max(0, savedListenState.scrollTop);
        wrap.scrollTop = target;
        // 页面刚渲染完时布局可能尚未稳定，下一帧再对齐一次。
        requestAnimationFrame(() => {
            wrap.scrollTop = target;
        });
        setTimeout(() => {
            if (wrap.scrollTop !== target) wrap.scrollTop = target;
        }, 200);
    }
}

// ==================== 连续播放 ====================

function togglePlayAll() {
    if (isPlayingAll) { stopAllPlayback(); return; }
    isPlayingAll = true;
    const btn = document.getElementById('btn-play-all');
    btn.textContent = '⏹ 停止';
    btn.classList.add('playing');
    currentPlayIndex = selectedIndex >= 0 ? selectedIndex : 0;
    playNextInSequence();
    smartPreload(currentPlayIndex);
}

function playNextInSequence() {
    if (!isPlayingAll) return;
    if (currentPlayIndex >= wordData.length) {
        const btn = document.getElementById('btn-play-all');
        btn.textContent = '▶ 连续播放';
        btn.classList.remove('playing');
        isPlayingAll = false;
        return;
    }
    highlightRow(currentPlayIndex);
    const idx = currentPlayIndex;
    playWordWithRepeat(idx);
    smartPreload(idx);
    // Blob URL 只保留最近一小段，避免连续听数千词后 WebView 内存持续膨胀。
    if (audioCache.size > MAX_AUDIO_CACHE_ENTRIES) trimAudioCache();
}

function getSpeedIntervals() {
    // 倍速	    重复间隔	切换间隔
    // 1x	    800ms	    1200ms
    // 1.5x	    533ms	    800ms
    // 1.75x	0ms	        0ms
    // 2x	    0ms	        0ms
    // 3x	    0ms	        0ms
    if (speedMultiplier >= 1.75) return { repeat: 0, next: 0 };
    if (speedMultiplier >= 1.5) return { repeat: 533, next: 800 };
    return { repeat: 800, next: 1200 };
}

function playWordWithRepeat(index) {
    if (!isPlayingAll || currentPlayIndex !== index) return;
    const voiceId = getWordVoice(index);
    const intervals = getSpeedIntervals();
    const callback = () => {
        if (!isPlayingAll || currentPlayIndex !== index) return;
        currentRepeat++;
        if (currentRepeat < repeatCount) {
            playTimer = setTimeout(() => playWordWithRepeat(index), intervals.repeat);
        } else {
            currentRepeat = 0;
            playTimer = setTimeout(() => {
                if (!isPlayingAll || currentPlayIndex !== index) return;
                currentPlayIndex++;
                playNextInSequence();
            }, intervals.next);
        }
    };
    playAudio(index, voiceId, callback);
}

// ==================== 下拉菜单 ====================

/**
 * 定位固定定位的下拉菜单到触发元素下方
 * 如果下方空间不足，则显示在上方
 */
function positionDropdown(triggerEl, dropdownEl) {
    const rect = triggerEl.getBoundingClientRect();
    const ddHeight = dropdownEl.scrollHeight || 200;
    const spaceBelow = window.innerHeight - rect.bottom;
    if (spaceBelow < ddHeight + 10 && rect.top > ddHeight) {
        // 显示在上方
        dropdownEl.style.top = (rect.top - ddHeight - 6) + 'px';
    } else {
        // 显示在下方
        dropdownEl.style.top = (rect.bottom + 6) + 'px';
    }
    dropdownEl.style.left = rect.left + 'px';
    // 音色菜单文字较长，保持最小宽度；次数和倍速菜单自适应内容宽度
    if (dropdownEl.id === 'voice-dropdown') {
        dropdownEl.style.minWidth = Math.max(rect.width, 160) + 'px';
    } else {
        dropdownEl.style.minWidth = 'auto';
    }
}

function toggleRepeatDropdown(event) {
    const s = document.getElementById('repeat-selector');
    const dd = document.getElementById('repeat-dropdown');
    const isOpening = !dd.classList.contains('open');
    s.classList.toggle('open');
    dd.classList.toggle('open');
    if (isOpening) {
        positionDropdown(s, dd);
    }
}

function selectRepeat(el, value) {
    document.getElementById('repeat-selector-text').textContent = `次数 ${value}`;
    document.querySelectorAll('.repeat-option').forEach(o => o.classList.remove('active'));
    el.classList.add('active');
    document.getElementById('repeat-selector').classList.remove('open');
    document.getElementById('repeat-dropdown').classList.remove('open');
    repeatCount = value;
    try { localStorage.setItem('listen_repeat', String(value)); } catch (e) {}
}

function toggleVoiceDropdown(event) {
    const s = document.getElementById('voice-selector');
    const dd = document.getElementById('voice-dropdown');
    const isOpening = !dd.classList.contains('open');
    s.classList.toggle('open');
    dd.classList.toggle('open');
    if (isOpening) {
        positionDropdown(s, dd);
    }
}

function selectVoice(el, value) {
    document.getElementById('voice-selector-text').textContent = el.textContent;
    document.querySelectorAll('.voice-option').forEach(o => o.classList.remove('active'));
    el.classList.add('active');
    document.getElementById('voice-selector').classList.remove('open');
    document.getElementById('voice-dropdown').classList.remove('open');
    preloadedVoiceMap.clear();
    setVoice(value === 'random' ? getRandomVoiceId() : value);
    try { localStorage.setItem('listen_voice', value); } catch (e) {}
}

function toggleSpeedDropdown(event) {
    const s = document.getElementById('speed-selector');
    const dd = document.getElementById('speed-dropdown');
    const isOpening = !dd.classList.contains('open');
    s.classList.toggle('open');
    dd.classList.toggle('open');
    if (isOpening) {
        positionDropdown(s, dd);
    }
}

function selectSpeed(el, value) {
    const label = value === 1 ? '1x' : value === 1.5 ? '1.5x' : value === 1.75 ? '1.75x' : value === 2 ? '2x' : '3x';
    document.getElementById('speed-selector-text').textContent = label;
    document.querySelectorAll('.speed-option').forEach(o => o.classList.remove('active'));
    el.classList.add('active');
    document.getElementById('speed-selector').classList.remove('open');
    document.getElementById('speed-dropdown').classList.remove('open');
    speedMultiplier = value;
    try { localStorage.setItem('listen_speed', String(value)); } catch (e) {}
}

function closeAllDropdowns() {
    document.querySelectorAll('.voice-selector.open, .repeat-selector.open, .speed-selector.open').forEach(el => el.classList.remove('open'));
    document.querySelectorAll('.voice-dropdown.open, .repeat-dropdown.open, .speed-dropdown.open').forEach(el => el.classList.remove('open'));
}

// ==================== 跳转 ====================

function onJumpKeydown(event) {
    if (event.key !== 'Enter') return;
    const input = document.getElementById('jump-input');
    const num = parseInt(input.value, 10);
    if (isNaN(num) || num < 1 || num > wordData.length) { input.value = ''; return; }
    const index = num - 1;
    if (isPlayingAll) stopAllPlayback();
    selectedIndex = index;
    highlightRow(index);
    input.value = '';
    input.blur();
    persistListenState();
}

// ==================== 计时器 ====================

let timerStartTime = null;
let timerInterval = null;

function startTimer() {
    timerStartTime = Date.now();
    updateTimer();
    timerInterval = setInterval(updateTimer, 1000);
}

function updateTimer() {
    if (!timerStartTime) return;
    const elapsed = Math.floor((Date.now() - timerStartTime) / 1000);
    const m = String(Math.floor(elapsed / 60)).padStart(2, '0');
    const s = String(elapsed % 60).padStart(2, '0');
    const el = document.getElementById('listen-timer');
    if (el) el.textContent = `${m}:${s}`;
}

function stopTimer() {
    if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
}

// ==================== 偏好设置恢复 ====================

function restoreUserPreferences() {
    const savedVoice = localStorage.getItem('listen_voice');
    if (savedVoice) {
        const opt = document.querySelector(`.voice-option[data-value="${savedVoice}"]`);
        if (opt) {
            document.querySelectorAll('.voice-option').forEach(o => o.classList.remove('active'));
            opt.classList.add('active');
            document.getElementById('voice-selector-text').textContent = opt.textContent;
            setVoice(savedVoice === 'random' ? getRandomVoiceId() : savedVoice);
        }
    } else {
        const first = document.querySelector('.voice-option');
        if (first) first.classList.add('active');
    }
    const savedRepeat = localStorage.getItem('listen_repeat');
    if (savedRepeat) {
        const v = parseInt(savedRepeat, 10);
        if (v >= 1 && v <= 4) {
            const opt = document.querySelector(`.repeat-option[data-value="${v}"]`);
            if (opt) {
                document.querySelectorAll('.repeat-option').forEach(o => o.classList.remove('active'));
                opt.classList.add('active');
                document.getElementById('repeat-selector-text').textContent = `次数 ${v}`;
                repeatCount = v;
            }
        }
    } else {
        const first = document.querySelector('.repeat-option');
        if (first) first.classList.add('active');
    }
    const savedSpeed = localStorage.getItem('listen_speed');
    if (savedSpeed) {
        const v = parseFloat(savedSpeed);
        if (v === 1 || v === 1.5 || v === 1.75 || v === 2 || v === 3) {
            const opt = document.querySelector(`.speed-option[data-value="${v}"]`);
            if (opt) {
                document.querySelectorAll('.speed-option').forEach(o => o.classList.remove('active'));
                opt.classList.add('active');
                const label = v === 1 ? '1x' : v === 1.5 ? '1.5x' : v === 1.75 ? '1.75x' : v === 2 ? '2x' : '3x';
                document.getElementById('speed-selector-text').textContent = label;
                speedMultiplier = v;
            }
        }
    } else {
        const first = document.querySelector('.speed-option');
        if (first) first.classList.add('active');
    }
}

// ==================== 单词详情弹窗 ====================

function showWordDetail(index) {
    const word = wordData[index];
    if (!word) return;
    const diac = word.word_diac || '';
    const translit = word.translit || '';
    const meaning = word.meaning_cn || '';
    let examplesHTML = '';
    if (word.example_ar_1 && word.example_en_1) {
        examplesHTML += `<div class="example-item"><div class="example-ar">${word.example_ar_1}</div><div class="example-en">${escapeHtml(word.example_en_1)}</div></div>`;
    }
    if (word.example_ar_2 && word.example_en_2) {
        examplesHTML += `<div class="example-item"><div class="example-ar">${word.example_ar_2}</div><div class="example-en">${escapeHtml(word.example_en_2)}</div></div>`;
    }
    const modalHTML = `
        <div class="listen-modal-overlay" id="listen-modal-overlay" onclick="closeWordDetail(event)">
            <div class="listen-modal" onclick="event.stopPropagation()">
                <button class="listen-modal-close" onclick="closeWordDetail()">✕</button>
                <div class="listen-modal-word">${escapeHtml(word.word)}</div>
                <div class="listen-modal-diac">${escapeHtml(diac)}</div>
                <div class="listen-modal-translit">${escapeHtml(translit)}</div>
                <div class="listen-modal-meaning">${escapeHtml(meaning)}</div>
                <div class="listen-modal-examples">${examplesHTML}</div>
            </div>
        </div>`;
    const old = document.getElementById('listen-modal-overlay');
    if (old) old.remove();
    document.body.insertAdjacentHTML('beforeend', modalHTML);
    requestAnimationFrame(() => document.getElementById('listen-modal-overlay').classList.add('show'));
}

function closeWordDetail(event) {
    if (event && event.target !== event.currentTarget) return;
    const overlay = document.getElementById('listen-modal-overlay');
    if (overlay) {
        overlay.classList.remove('show');
        setTimeout(() => { if (overlay.parentNode) overlay.remove(); }, 200);
    }
}

// ==================== 初始化 ====================

// 点击页面其他区域关闭下拉菜单
document.addEventListener('click', (e) => {
    const sel = e.target.closest('.voice-selector, .repeat-selector, .speed-selector, .voice-dropdown, .repeat-dropdown, .speed-dropdown');
    if (!sel) closeAllDropdowns();
});
document.addEventListener('DOMContentLoaded', async () => {
    await loadWordData();
    if (wordData.length > 0) {
        renderListenList();
        restoreListenState();
    }
    restoreUserPreferences();
    startTimer();

    // iframe 切换时先停止连续播放；真正销毁页面时再释放 Blob URL。
    window.addEventListener('pagehide', () => {
        persistListenState();
        stopAllPlayback();
    });
    window.addEventListener('beforeunload', () => {
        persistListenState();
        stopAllPlayback();
        clearAudioCache();
        stopTimer();
    });
    window.addEventListener('error', () => stopAllPlayback());
});
