/* The version shown under the main menu. Raise it with every update, here and in package.json. */
(function (root, v) {
  if (typeof module === 'object' && module.exports) module.exports = v;
  else root.WWVersion = v;
})(typeof self !== 'undefined' ? self : this, { number: '1.6.0', date: 'December 31, 2026' });
