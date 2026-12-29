'use strict';

const { env } = require('./config/env');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');
const logger = require('./config/logger');
const httpStatus = require('./constants/httpStatus');
const ApiError = require('./utils/ApiError');
const responseFormatter = require('./middleware/response.middleware');
const notFoundHandler = require('./middleware/notFound.middleware');
const errorHandler = require('./middleware/errorHandler.middleware');
const v1Routes = require('./routes');
const webhookRoute = require('./routes/webhook.route');

const app = express();

app.set('trust proxy', 1);
app.use(helmet());
// Must come before anything that can fail: errorHandler needs res.fail
app.use(responseFormatter);
app.use(cookieParser());

const ALLOWED_ORIGINS = (env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const allowAnyOrigin = env.NODE_ENV !== 'production' && ALLOWED_ORIGINS.length === 0;

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (allowAnyOrigin || ALLOWED_ORIGINS.includes(origin)) {
        return callback(null, true);
      }
      callback(new ApiError(httpStatus.FORBIDDEN, 'Origin not allowed'));
    },
    credentials: true,
  }),
);

app.use(
  morgan('combined', {
    stream: {
      write: (line) => logger.http(line.trim()),
    },
  }),
);
// webhook route 
app.use('/', webhookRoute);

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

const basePath = `/api/${env.API_VERSION}`;
app.use(basePath, v1Routes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
