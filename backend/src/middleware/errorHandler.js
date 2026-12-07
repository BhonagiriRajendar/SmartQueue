const ApiError = require('../utils/ApiError');

function notFound(req, res, next) {
  next(ApiError.notFound(`Route ${req.method} ${req.originalUrl} not found`));
}

function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  const status = Number.isInteger(error.status) ? error.status : 500;
  if (status >= 500) console.error(error);

  const response = {
    success: false,
    message: status >= 500 ? 'An unexpected server error occurred' : error.message,
  };
  if (error.details) response.details = error.details;
  res.status(status).json(response);
}

module.exports = { notFound, errorHandler };