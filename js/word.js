/**
 * word.js - 背词功能（html/word.html 使用）
 */

let currentAudio = null;
let wordIndex = 0;
let wordMeaningVisible = false;

/**
 * 返回首页
 */
function goHome() {
    stopAudio();
    window.parent.goHome();
}

/**
 * 停止音频
 */
function stopAudio() {
    if (currentAudio) {
        currentAudio.pause();
        currentAudio.currentTime = 0;
        currentAudio = null;
    }
}

/**
 * 播放音频
 */
function playAudio(index, callback) {
    if (!wordData[index]) {
        if (callback) callback();
        return;
    }
    stopAudio();
    const word = wordData[index];
    const audioPath = getAudioPath(word.id);
    currentAudio = new Audio(audioPath);
    if (callback) {
        currentAudio.addEventListener('ended', callback, { once: true });
    }
    currentAudio.addEventListener('error', () => {
        speakWord(word.word);
        if (callback) callback();
    }, { once: true });
    currentAudio.play().catch(() => {
        speakWord(word.word);
        if (callback) callback();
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

function showWord(index) {
    if (!wordData.length || index < 0 || index >= wordData.length) return;
    const word = wordData[index];
    wordMeaningVisible = false;
    document.getElementById('card-word').textContent = word.word;
    document.getElementById('card-diac').textContent = word.word_diac || '';
    document.getElementById('card-translit').textContent = word.translit || '';
    const meaningEl = document.getElementById('card-meaning');
    meaningEl.style.display = 'none';
    meaningEl.textContent = word.meaning_cn;
    const examplesEl = document.getElementById('card-examples');
    examplesEl.style.display = 'none';
    examplesEl.innerHTML = buildExamplesHTML(word);
    document.getElementById('word-counter').textContent = `${index + 1}/${totalWords}`;
    document.querySelector('#word-content .action-btn:first-child').textContent = '显示释义';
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
    const btn = document.querySelector('#word-content .action-btn:first-child');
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

function prevWord() {
    if (wordIndex > 0) { wordIndex--; showWord(wordIndex); stopAudio(); }
}

function nextWord() {
    if (wordIndex < totalWords - 1) { wordIndex++; showWord(wordIndex); stopAudio(); }
}

// 键盘快捷键
document.addEventListener('keydown', (e) => {
    switch (e.key) {
        case 'ArrowLeft': prevWord(); e.preventDefault(); break;
        case 'ArrowRight': nextWord(); e.preventDefault(); break;
        case ' ': toggleMeaning(); e.preventDefault(); break;
        case 'Enter': playWordAudio(); e.preventDefault(); break;
    }
});

// 触摸滑动
let touchStartX = 0;
document.addEventListener('touchstart', (e) => { touchStartX = e.changedTouches[0].screenX; }, { passive: true });
document.addEventListener('touchend', (e) => {
    const d = e.changedTouches[0].screenX - touchStartX;
    if (Math.abs(d) > 50) { d < 0 ? nextWord() : prevWord(); }
}, { passive: true });

// 初始化
document.addEventListener('DOMContentLoaded', async () => {
    await loadWordData();
    if (wordData.length > 0) showWord(0);
});
