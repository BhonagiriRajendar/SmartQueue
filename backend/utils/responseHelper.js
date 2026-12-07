/**
 * Standardized API response helpers.
 */

/**
 * Send a successful response.
 * @param {object} res - Express response
 * @param {any} data - Response data
 * @param {string} [message] - Optional message
 * @param {number} [statusCode=200]
 */
function success(res, data, message = 'Success', statusCode = 200) {
  return res.status(statusCode).json({
    success: true,
    message,
    data,
  });
}

/**
 * Send a created (201) response.
 */
function created(res, data, message = 'Created successfully') {
  return success(res, data, message, 201);
}

/**
 * Send an error response.
 * @param {object} res
 * @param {string} message
 * @param {number} [statusCode=500]
 * @param {any} [errors]
 */
function error(res, message = 'Internal server error', statusCode = 500, errors = null) {
  const body = {
    success: false,
    message,
  };
  if (errors) {
    body.errors = errors;
  }
  return res.status(statusCode).json(body);
}

/**
 * Send a 404 not found response.
 */
function notFound(res, message = 'Resource not found') {
  return error(res, message, 404);
}

/**
 * Send a 401 unauthorized response.
 */
function unauthorized(res, message = 'Unauthorized') {
  return error(res, message, 401);
}

/**
 * Send a 403 forbidden response.
 */
function forbidden(res, message = 'Forbidden') {
  return error(res, message, 403);
}

/**
 * Send a 400 bad request response.
 */
function badRequest(res, message = 'Bad request', errors = null) {
  return error(res, message, 400, errors);
}

/**
 * Paginated response helper.
 */
function paginated(res, data, pagination, message = 'Success') {
  return res.status(200).json({
    success: true,
    message,
    data,
    pagination,
  });
}

module.exports = { success, created, error, notFound, unauthorized, forbidden, badRequest, paginated };
