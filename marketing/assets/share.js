/*
 * "Send this to a friend who could host" on /new-to-mahjong/. Uses the
 * phone's share sheet when there is one; otherwise copies the link and says
 * so in the page's role="status" element.
 */
(function () {
  var LINK = 'https://mahjhero.com/?src=new_to_mahjong_share';
  var button = document.querySelector('[data-share]');
  var status = document.getElementById('share-status');
  if (!button || !status) return;

  function say(text) {
    // Cleared first so a repeated message is announced again.
    status.textContent = '';
    setTimeout(function () {
      status.textContent = text;
    }, 50);
  }
  function copied() {
    say('Link copied. Paste it into a message to your friend.');
  }
  function fallback() {
    say('Copy this link: ' + LINK);
  }
  function copy() {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(LINK).then(copied, fallback);
    } else {
      fallback();
    }
  }

  // The button is hidden in the markup, so without JavaScript it never shows.
  button.hidden = false;
  button.addEventListener('click', function () {
    if (!navigator.share) return copy();
    navigator
      .share({ title: 'Host a Mahj Night', text: 'You could host a Mahj Night, and MahjHero plans the tables.', url: LINK })
      .catch(function (err) {
        // Closing the share sheet is not a failure; anything else is.
        if (!err || err.name !== 'AbortError') copy();
      });
  });
})();
