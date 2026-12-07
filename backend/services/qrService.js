const QRCode = require('qrcode');
const { generateSecureToken } = require('../utils/crypto');
const logger = require('../utils/logger');

/**
 * Generate a secure, opaque QR secret (32 random bytes → 64 hex chars).
 * This secret is stored in queue_tokens.qr_secret and embedded in the QR code URL.
 * It contains NO patient or medical information.
 *
 * @returns {string} 64-character hex string
 */
function generateQRSecret() {
  return generateSecureToken(32);
}

/**
 * Build the patient-facing URL that the QR code encodes.
 * When scanned, navigates to the patient tracking page.
 *
 * @param {string} qrSecret
 * @returns {string}
 */
function buildTrackingUrl(qrSecret) {
  const baseUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
  return `${baseUrl}/track/${qrSecret}`;
}

/**
 * Generate a QR code as a base64 Data URL (PNG).
 * Safe to embed directly in <img src="..."> or convert to Buffer.
 *
 * @param {string} qrSecret - The opaque secret for this token
 * @returns {Promise<string>} Data URL (data:image/png;base64,...)
 */
async function generateQRDataUrl(qrSecret) {
  const url = buildTrackingUrl(qrSecret);
  try {
    const dataUrl = await QRCode.toDataURL(url, {
      errorCorrectionLevel: 'H',
      type: 'image/png',
      quality: 0.9,
      margin: 2,
      color: {
        dark: '#1a365d',  // Dark blue dots
        light: '#ffffff', // White background
      },
      width: 300,
    });
    return dataUrl;
  } catch (err) {
    logger.error(`QR generation failed: ${err.message}`);
    throw new Error('Failed to generate QR code');
  }
}

/**
 * Generate a QR code as an SVG string.
 * Useful for printing and scaling.
 *
 * @param {string} qrSecret
 * @returns {Promise<string>} SVG string
 */
async function generateQRSvg(qrSecret) {
  const url = buildTrackingUrl(qrSecret);
  try {
    const svg = await QRCode.toString(url, {
      type: 'svg',
      errorCorrectionLevel: 'H',
      margin: 2,
      color: {
        dark: '#1a365d',
        light: '#ffffff',
      },
    });
    return svg;
  } catch (err) {
    logger.error(`QR SVG generation failed: ${err.message}`);
    throw new Error('Failed to generate QR code SVG');
  }
}

/**
 * Generate a QR code as a PNG Buffer.
 * Useful for saving to disk or sending as binary response.
 *
 * @param {string} qrSecret
 * @returns {Promise<Buffer>}
 */
async function generateQRBuffer(qrSecret) {
  const url = buildTrackingUrl(qrSecret);
  try {
    const buffer = await QRCode.toBuffer(url, {
      errorCorrectionLevel: 'H',
      type: 'png',
      margin: 2,
      width: 300,
    });
    return buffer;
  } catch (err) {
    logger.error(`QR buffer generation failed: ${err.message}`);
    throw new Error('Failed to generate QR code buffer');
  }
}

module.exports = {
  generateQRSecret,
  buildTrackingUrl,
  generateQRDataUrl,
  generateQRSvg,
  generateQRBuffer,
};
