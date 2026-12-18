// 小窓から開いた埋め込みカレンダー（URL の末尾が #minical）にだけ目印を付ける。
// embed.css はこの目印があるときだけ効くので、他のサイトに埋め込まれたカレンダーの見た目は変えない。
if (location.hash === '#minical') document.documentElement.classList.add('minical');
