const { validationResult } = require('express-validator');
const { badRequest } = require('../utils/responseHelper');

/**
 * Runs express-validator's validationResult and returns 400 if any errors found.
 * Place this middleware AFTER your express-validator chain in the route.
 *
 * Usage:
 *   router.post('/login', [...validators], validate, loginController)
 */
function validate(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const formattedErrors = errors.array().map((e) => ({
      field: e.path || e.param,
      message: e.msg,
    }));
    return badRequest(res, 'Validation failed', formattedErrors);
  }
  next();
}

module.exports = { validate };
