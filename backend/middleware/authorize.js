const { forbidden } = require('../utils/responseHelper');

/**
 * Role-based authorization middleware factory.
 * @param  {...string} allowedRoles - Roles that are permitted
 * @returns {Function} Express middleware
 *
 * Usage: router.get('/admin/users', authenticate, authorize('admin'), handler)
 */
function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return forbidden(res, 'Authentication required');
    }

    if (!allowedRoles.includes(req.user.role)) {
      return forbidden(res, `Access denied. Required role: ${allowedRoles.join(' or ')}`);
    }

    next();
  };
}

module.exports = { authorize };
