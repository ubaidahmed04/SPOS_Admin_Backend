'use strict';

/**
 * Cuts a string to at most maxBytes of UTF-8 without splitting a character.
 * Oracle VARCHAR2 limits here are in bytes, not characters.
 */
function truncateBytes(value, maxBytes) {
  const buf = Buffer.from(String(value), 'utf8');
  if (buf.length <= maxBytes) return String(value);

  let end = maxBytes;
  // 10xxxxxx marks a byte in the middle of a character
  while (end > 0 && (buf[end] & 0xc0) === 0x80) end -= 1;
  return buf.toString('utf8', 0, end);
}

module.exports = truncateBytes;
