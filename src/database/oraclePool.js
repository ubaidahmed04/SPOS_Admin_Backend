'use strict';

const path = require('path');
const oracledb = require('oracledb');
const { env } = require('../config/env');
const logger = require('../config/logger');

// Global DB settings
oracledb.outFormat = oracledb.OUT_FORMAT_OBJECT;
oracledb.autoCommit = false;
oracledb.fetchAsString = [oracledb.CLOB];

const CLIENT_LIB_DIR =
  process.platform === 'win32'
    ? path.resolve(__dirname, '../../../Oracle/instantclient_21_3')
    : '/cloudclusters/oracle/instantclient_19_28';

let pool;
let poolPromise;

/**
 * Loads the Oracle client (Thick mode). Oracle 11g is not supported by Thin
 * mode, so a load failure must stop the application.
 */
function initThickClient() {
  try {
    oracledb.initOracleClient({ libDir: CLIENT_LIB_DIR });
  } catch (err) {
    logger.error(`Oracle client failed to load from ${CLIENT_LIB_DIR}`, err);
    throw err;
  }
  if (oracledb.thin) {
    throw new Error('Oracle driver is in Thin mode, which does not support Oracle 11g');
  }
}

async function createPool() {
  initThickClient();

  const created = await oracledb.createPool({
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    connectString: env.DB_CONNECT_STRING,
    // Keep at 0: a non-zero minimum makes the driver open connections in the
    // background, and its retries flooded the listener log when they failed.
    poolMin: 0,
    poolMax: env.ORACLE_POOL_MAX ?? env.DB_POOL_MAX,
    poolIncrement: env.ORACLE_POOL_INCREMENT,
    poolTimeout: env.ORACLE_POOL_TIMEOUT,
  });
  logger.info('Oracle connection pool created');
  return created;
}

/**
 * Creates the shared pool. Concurrent callers get the same pool.
 */
function initPool() {
  if (!poolPromise) {
    poolPromise = createPool().then(
      (created) => {
        pool = created;
        return created;
      },
      (err) => {
        poolPromise = undefined;
        throw err;
      },
    );
  }
  return poolPromise;
}

function getPool() {
  if (!pool) {
    throw new Error('Oracle pool not initialized. Call initPool() first.');
  }
  return pool;
}

async function releaseConnection(connection) {
  try {
    await connection.close();
  } catch (err) {
    logger.warn('Error closing Oracle connection', err);
  }
}

/**
 * Standard query wrapper (no implicit transaction management)
 */
async function withConnection(fn) {
  const connection = await getPool().getConnection();
  try {
    return await fn(connection);
  } finally {
    await releaseConnection(connection);
  }
}

/**
 * Transaction wrapper with explicit commit and rollback
 */
async function withTransaction(fn) {
  const connection = await getPool().getConnection();
  try {
    const result = await fn(connection);
    await connection.commit();
    return result;
  } catch (err) {
    try {
      await connection.rollback();
    } catch (rbErr) {
      logger.error('Oracle rollback failed', rbErr);
    }
    throw err;
  } finally {
    await releaseConnection(connection);
  }
}

async function closePool() {
  if (!poolPromise) return;
  try {
    const current = await poolPromise;
    await current.close(10);
    logger.info('Oracle pool closed');
  } catch (err) {
    logger.error('Error closing Oracle pool', err);
  } finally {
    pool = undefined;
    poolPromise = undefined;
  }
}

module.exports = {
  initPool,
  getPool,
  withConnection,
  withTransaction,
  closePool,
  oracledb,
};
