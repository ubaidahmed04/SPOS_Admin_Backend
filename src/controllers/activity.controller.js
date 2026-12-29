'use strict';

const httpStatus = require('../constants/httpStatus');
const logger = require('../config/logger');
const { fetchRecentActivities } = require('../services/activity.service');

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

function parseLimit(value) {
  const limit = parseInt(value, 10);
  if (Number.isNaN(limit)) return DEFAULT_LIMIT;
  return Math.min(Math.max(limit, 1), MAX_LIMIT);
}

/**
 * Supports an optional query param 'limit' (1-50, default 10).
 */
async function getRecentActivities(req, res) {
  try {
    const limit = parseLimit(req.query.limit);

    const result = await fetchRecentActivities(limit);

    if (result?.code === 'DB_CONNECTION_ERROR') {
      return res.fail(httpStatus.SERVICE_UNAVAILABLE, 'Database not connected');
    }

    return res.success(
      result || [], 
      result?.length ? 'Recent activities fetched successfully' : 'No recent activities found'
    );
  } catch (error) {
    logger.error('getRecentActivities Error =>', error);
    return res.fail(httpStatus.INTERNAL_SERVER_ERROR, 'Internal Server Error');
  }
}

module.exports = {
  getRecentActivities,
};