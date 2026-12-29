'use strict';

const { env } = require('./env');

const levels = { error: 0, warn: 1, info: 2, http: 3, debug: 4 };
const currentLevel = env.NODE_ENV === 'production' ? levels.info : levels.debug;

// The same error/warning is written at most once per window, with a count.
const REPEAT_WINDOW_MS = 60 * 1000;
const repeats = new Map();

function serialiseError(err) {
  const out = { message: err.message };
  if (err.code) out.code = err.code;
  if (err.stack) out.stack = err.stack;
  return out;
}

/** Error fields are not enumerable, so spreading an Error loses them. */
function normaliseMeta(meta) {
  if (!meta) return {};
  if (meta instanceof Error) return { error: serialiseError(meta) };
  if (typeof meta !== 'object') return { detail: meta };

  const out = {};
  for (const [key, value] of Object.entries(meta)) {
    out[key] = value instanceof Error ? serialiseError(value) : value;
  }
  return out;
}

function write(level, message, meta) {
  const line = JSON.stringify({ ...meta, ts: new Date().toISOString(), level, message });
  if (level === 'error') {
    // eslint-disable-next-line no-console
    console.error(line);
  } else {
    // eslint-disable-next-line no-console
    console.log(line);
  }
}

/**
 * A database error is identified by the error itself, not by the caller: when
 * the DB is down every endpoint fails with the same error.
 */
function repeatKey(level, message, meta) {
  const err = meta.error;
  if (!err?.message) return `${level}|${message}`;
  const isDbError = /^(ORA|NJS|DPI|TNS)-/.test(err.code || err.message);
  const errText = err.message.replace(/\(?CONNECTION_ID=[^)\s]*\)?/g, '');
  return isDbError ? `db|${errText}` : `${level}|${message}|${errText}`;
}

function armRepeatWindow(key, entry) {
  setTimeout(() => {
    if (entry.count === 0) {
      repeats.delete(key);
      return;
    }
    const { stack, ...error } = entry.meta.error || {};
    write(entry.level, entry.message, {
      ...entry.meta,
      ...(entry.meta.error && { error }),
      repeated: entry.count,
    });
    entry.count = 0;
    armRepeatWindow(key, entry);
  }, REPEAT_WINDOW_MS).unref();
}

function log(level, message, rawMeta) {
  if (levels[level] > currentLevel) return;
  const meta = normaliseMeta(rawMeta);

  if (levels[level] <= levels.warn) {
    const key = repeatKey(level, message, meta);
    const existing = repeats.get(key);
    if (existing) {
      existing.count += 1;
      return;
    }
    const entry = { level, message, meta, count: 0 };
    repeats.set(key, entry);
    armRepeatWindow(key, entry);
  }

  write(level, message, meta);
}

module.exports = {
  error: (message, meta) => log('error', message, meta),
  warn: (message, meta) => log('warn', message, meta),
  info: (message, meta) => log('info', message, meta),
  http: (message, meta) => log('http', message, meta),
  debug: (message, meta) => log('debug', message, meta),
};
