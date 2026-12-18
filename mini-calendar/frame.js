// google.com に直接埋め込めないときの中継ページ。?id= のカレンダーを表示する。
const url = MiniCalCore.buildEmbedUrl(new URLSearchParams(location.search).get('id'));
if (url) document.getElementById('cal').src = url;
