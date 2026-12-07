const QRCode = require('qrcode');
const env = require('../config/env');

function trackingUrl(secret) {
  return `${env.frontendUrl.replace(/\/$/, '')}/track/${encodeURIComponent(secret)}`;
}

async function createQrDataUrl(secret) {
  return QRCode.toDataURL(trackingUrl(secret), {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 320,
  });
}

module.exports = { trackingUrl, createQrDataUrl };