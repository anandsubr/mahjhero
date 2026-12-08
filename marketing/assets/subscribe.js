/*
 * The hosting-tips sign-up on /how-hosting-works/. Without JavaScript the
 * form posts to /api/subscribe and comes back to ?joined=1#tips-joined or
 * ?joined=0#tips-failed, whose messages CSS :target reveals; with it, the post goes as JSON and the answer shows in place. Messages go
 * in the page's role="status" element.
 */
(function () {
  var MESSAGES = {
    ok: "You're on the list.",
    email: 'Check that email address.',
    failed: "That didn't go through. Try again in a minute.",
  };
  var form = document.querySelector('form[data-subscribe]');
  var status = document.getElementById('tips-status');
  if (!form || !status) return;

  function say(text) {
    status.textContent = text;
  }
  function joined() {
    form.parentNode.removeChild(form);
    say(MESSAGES.ok);
  }

  // The no-JavaScript answers (#tips-joined, #tips-failed, shown by CSS
  // :target) are dropped here, so only the status line ever speaks.
  ['tips-joined', 'tips-failed'].forEach(function (id) {
    var note = document.getElementById(id);
    if (note) note.parentNode.removeChild(note);
  });

  var back = new URLSearchParams(window.location.search).get('joined');
  if (back === '1') joined();
  else if (back === '0') say(MESSAGES.failed);

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    var button = form.querySelector('button[type="submit"]');
    var value = function (name) {
      var field = form.elements.namedItem(name);
      return field && typeof field.value === 'string' ? field.value : '';
    };
    if (button) button.disabled = true;
    say('');
    fetch(form.getAttribute('action'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ email: value('email').trim(), website: value('website'), src: value('src') }),
    })
      .then(function (res) {
        if (res.ok) return joined();
        say(res.status === 400 ? MESSAGES.email : MESSAGES.failed);
        if (button) button.disabled = false;
      })
      .catch(function () {
        say(MESSAGES.failed);
        if (button) button.disabled = false;
      });
  });
})();
