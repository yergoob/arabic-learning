/**
 * app.js - 主页面（index.html）逻辑
 * 负责页面导航、iframe 管理和"上次打开的页面"恢复
 */

// 上一次停留在哪个功能页面（存 localStorage，下次启动自动回到该页面）
const LAST_PAGE_KEY = 'app_last_page';
// 从开始界面主动返回首页时置为 'home'，这样下次启动停留在开始界面
const LAUNCH_TARGET_KEY = 'app_launch_target';

function isWebAppPage(url) {
    return url === 'html/listen.html' || url === 'html/word.html';
}

/**
 * 通过 iframe 打开功能页面
 * @param {string} pageUrl - 页面路径
 */
function openPage(pageUrl) {
    // 隐藏开始界面
    document.getElementById('page-start').classList.remove('active');

    // 显示 iframe 容器
    const framePage = document.getElementById('page-frame');
    framePage.classList.add('active');

    // 设置 iframe 源
    const frame = document.getElementById('func-frame');
    frame.src = pageUrl;

    // 记住当前停留的页面，下次启动时恢复
    try {
        localStorage.setItem(LAST_PAGE_KEY, pageUrl);
        localStorage.setItem(LAUNCH_TARGET_KEY, 'page');
    } catch (e) {}
}

/**
 * 返回首页（由 iframe 内的返回按钮调用）
 */
function goHome() {
    // 隐藏 iframe 容器
    document.getElementById('page-frame').classList.remove('active');

    // 显示开始界面
    document.getElementById('page-start').classList.add('active');

    // 清空 iframe
    const frame = document.getElementById('func-frame');
    frame.src = '';

    // 用户主动返回首页：下次启动就停在开始界面，不再自动跳回功能页
    try {
        localStorage.setItem(LAUNCH_TARGET_KEY, 'home');
    } catch (e) {}
}

/**
 * 启动时恢复上次停留的页面
 * 只有上次是在功能页面（听播/背词）里直接退出时才恢复
 */
function restoreLastPage() {
    try {
        const lastPage = localStorage.getItem(LAST_PAGE_KEY);
        const launchTarget = localStorage.getItem(LAUNCH_TARGET_KEY);
        if (launchTarget === 'page' && isWebAppPage(lastPage)) {
            openPage(lastPage);
        }
    } catch (e) {}
}

document.addEventListener('DOMContentLoaded', restoreLastPage);
