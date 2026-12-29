'use strict';

const logger = require('../config/logger');
const httpStatus = require('../constants/httpStatus');

function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  const status = err.statusCode || err.status || httpStatus.INTERNAL_SERVER_ERROR;

  if (status >= 500) {
    logger.error('Unhandled request error', err);
    return res.fail(status, 'Internal Server Error');
  }

  const message = err.type === 'entity.parse.failed' ? 'Invalid JSON in request body' : err.message;
  logger.warn('Request rejected', { status, reason: message });
  return res.fail(status, message);
}

module.exports = errorHandler;
