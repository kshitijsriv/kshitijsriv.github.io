// Photos open full screen. Click a photo in any [data-gallery]; arrow keys or swipe to move,
// Esc or a click on the backdrop to close. Links work as before without JavaScript.
(function () {
  var box, img, count, open, items = [], i = 0, x0 = null;

  function build() {
    box = document.createElement('div');
    box.className = 'lb';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.innerHTML = '<img alt="" /><div class="lb-bar"><span class="lb-n"></span>' +
      '<a class="lb-open">Open post</a><button class="lb-x" type="button">Close</button></div>' +
      '<button class="lb-prev" type="button" aria-label="Previous"></button><button class="lb-next" type="button" aria-label="Next"></button>';
    img = box.querySelector('img');
    count = box.querySelector('.lb-n');
    open = box.querySelector('.lb-open');
    box.querySelector('.lb-x').onclick = close;
    box.querySelector('.lb-prev').onclick = function () { go(-1); };
    box.querySelector('.lb-next').onclick = function () { go(1); };
    box.addEventListener('click', function (e) { if (e.target === box) close(); });
    box.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
    box.addEventListener('touchend', function (e) {
      if (x0 === null) return;
      var dx = e.changedTouches[0].clientX - x0;
      x0 = null;
      if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
    });
    document.body.appendChild(box);
  }

  function show() {
    var a = items[i];
    img.src = a.getAttribute('data-full');
    count.textContent = items.length > 1 ? (i + 1) + ' / ' + items.length : '';
    var href = a.getAttribute('href');
    var page = href && href !== a.getAttribute('data-full') && href !== location.pathname;
    open.style.display = page ? '' : 'none';
    if (page) open.href = href;
    box.classList.toggle('lb-one', items.length < 2);
    [i - 1, i + 1].forEach(function (j) { if (items[j]) new Image().src = items[j].getAttribute('data-full'); });
  }

  function go(d) { if (items.length > 1) { i = (i + d + items.length) % items.length; show(); } }

  function close() {
    box.classList.remove('on');
    document.documentElement.style.overflow = '';
    img.removeAttribute('src');
  }

  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-gallery] a[data-full]');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault();
    if (!box) build();
    items = Array.prototype.slice.call(a.closest('[data-gallery]').querySelectorAll('a[data-full]'));
    i = items.indexOf(a);
    show();
    box.classList.add('on');
    document.documentElement.style.overflow = 'hidden';
    box.querySelector('.lb-x').focus();
  });

  document.addEventListener('keydown', function (e) {
    if (!box || !box.classList.contains('on')) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowLeft') go(-1);
    else if (e.key === 'ArrowRight') go(1);
  });
})();
