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
    status.textContent = text;
  }
  function copied() {
    say('Link copied. Paste it into a message to your friend.');
  }
  function fallback() {
    say('Copy this link: ' + LINK);
  }

  button.addEventListener('click', function () {
    if (navigator.share) {
      navigator
        .share({ title: 'Host a Mahj Night', text: 'You could host a Mahj Night, and MahjHero plans the tables.', url: LINK })
        .catch(function () {});
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(LINK).then(copied, fallback);
    } else {
      fallback();
    }
  });
})();
