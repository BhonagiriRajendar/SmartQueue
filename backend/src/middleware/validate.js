const { validationResult } = require('express-validator');
const ApiError = require('../utils/ApiError');

function validate(req, res, next) {
  const result = validationResult(req);
  if (!result.isEmpty()) {
    return next(ApiError.badRequest('Validation failed', result.array().map(({ path, msg }) => ({
      field: path,
      message: msg,
    }))));
  }
  next();
}

module.exports = { validate };