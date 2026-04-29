/**
 * app.js - 主页面（index.html）逻辑
 * 负责页面导航和 iframe 管理
 */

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
}
