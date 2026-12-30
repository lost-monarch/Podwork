// Checks on what the user types for a connection. Used by the window and again before anything is run.
(function (root) {
  const HOST = /^[A-Za-z0-9]([A-Za-z0-9.:-]*[A-Za-z0-9])?$/;
  function badField(k, v) {
    const x = String(v ?? '').trim();
    if (k === 'host') return !x ? 'Enter an address.' : HOST.test(x) ? '' : 'Use only an IP address or a name, without spaces or slashes.';
    if (k === 'away') return !x || HOST.test(x) ? '' : 'Use only an IP address or a name, without spaces or slashes.';
    if (k === 'port') return /^\d+$/.test(x) && +x > 0 && +x < 65536 ? '' : 'Use a number from 1 to 65535.';
    if (k === 'user') return !x ? 'Enter a username.' : /^[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(x) ? '' : 'Use the login name, without spaces.';
    if (k === 'key') return !x ? 'Enter where the key file is.' : /^[~/]/.test(x) && !/["\n]/.test(x) ? '' : 'Start with ~ or /, for example ~/.ssh/orca_jobs.';
    if (k === 'ram') return /^\d+$/.test(x) && +x > 0 && +x < 4097 ? '' : 'Use a whole number of GB.';
    if (k === 'mac') return !x || /^([0-9a-f]{2}[:-]){5}[0-9a-f]{2}$/i.test(x) ? '' : 'Use six pairs, like 00:00:5E:00:53:01.';
    return '';
  }
  const badDevice = (d) => ['host', 'port', 'away', 'user', 'key', 'mac'].map((k) => badField(k, d[k])).find(Boolean) || '';
  if (typeof module === 'object' && module.exports) module.exports = { badField, badDevice }; else Object.assign(root, { badField, badDevice });
})(this);
