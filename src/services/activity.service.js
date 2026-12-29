const oracledb = require('oracledb');
const { withConnection, withTransaction } = require('../database/oraclePool');
const logger = require('../config/logger');
const truncateBytes = require('../utils/truncateBytes');

// AUDIT_LOGS column sizes, in bytes
const MAX_TEXT_BYTES = 500;
const MAX_USER_BYTES = 80;

// Success messages returned by the add_edit_* / delete_* procedures
const ACTIONS = {
  'Successfully Inserted': 'added',
  'Successfully Updated': 'updated',
  'Successfully Deleted': 'deleted',
};

// Get Recent Activities
async function fetchRecentActivities(limit = 10) {
  return withConnection(async (conn) => {
    const result = await conn.execute(
      `BEGIN get_recent_activities(:limit, :cursor); END;`,
      {
        limit: limit,
        cursor: { type: oracledb.CURSOR, dir: oracledb.BIND_OUT }
      }
    );

    const resultSet = result.outBinds.cursor;
    const rows = [];
    let row;
    while ((row = await resultSet.getRow())) {
      rows.push({
        id: row.LOGID,
        text: row.ACTIVITYTEXT,
        user: row.CREATEDBY,
        time: row.CREATEDAT, // Date Object
      });
    }
    await resultSet.close();
    return rows;
  });
}

async function createActivityLog(text, username) {
  return withTransaction(async (conn) => {
    const result = await conn.execute(
      `BEGIN log_activity(:text, :username, :message); END;`,
      {
        text: truncateBytes(text, MAX_TEXT_BYTES),
        username: truncateBytes(username, MAX_USER_BYTES),
        message: { type: oracledb.STRING, dir: oracledb.BIND_OUT, maxSize: 500 },
      }
    );
    return result.outBinds.message;
  });
}

/**
 * Records an add, update or delete of a business record. `resultMessage` is the
 * message from the procedure that made the change; anything other than a
 * success message is ignored. Never throws, so callers need not await it.
 */
async function logRecordChange({ entity, id, name, resultMessage, actor }) {
  const action = ACTIONS[resultMessage];
  if (!action) return;

  try {
    const label = name ? `'${name}'` : `#${id}`;
    const message = await createActivityLog(`${entity} ${label} was ${action} by ${actor}`, actor);
    // LOG_ACTIVITY reports failure in its message instead of raising an error
    if (/failed/i.test(message || '')) {
      logger.warn('Activity log was not saved', { entity, action, dbMessage: message });
    }
  } catch (err) {
    logger.warn('Activity log was not saved', err);
  }
}

module.exports = { fetchRecentActivities, logRecordChange };
