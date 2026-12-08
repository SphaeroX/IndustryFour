// IndustryFour – Kern-Screens: Zustand über den Anker (#leer, #laedt, #fehler …), Schema über ?theme=dark oder den Umschalter.
(function () {
  var root = document.documentElement;
  root.classList.add('js');
  var q = new URLSearchParams(location.search).get('theme');
  var saved = null;
  try { saved = localStorage.getItem('i4-theme'); } catch (e) {}
  var theme = q || saved || (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  root.setAttribute('data-theme', theme);
  function show() {
    var id = decodeURIComponent(location.hash.slice(1));
    var blocks = document.querySelectorAll('.state-block');
    var target = document.querySelector('.state-block[data-state="' + id + '"]');
    if (!target) { if (document.querySelector('.state-block.is-shown') && id) return; target = blocks[0]; }
    blocks.forEach(function (b) { b.classList.toggle('is-shown', b === target); });
    document.title = document.title.replace(/ · .*$/, '') + ' · ' + target.getAttribute('data-label');
    window.scrollTo(0, 0);
  }
  show();
  window.addEventListener('hashchange', show);
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-toggle-theme]');
    if (t) { var n = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'; root.setAttribute('data-theme', n); try { localStorage.setItem('i4-theme', n); } catch (err) {} }
    var a = e.target.closest('a[href="#"]'); if (a) e.preventDefault();
  });
})();
