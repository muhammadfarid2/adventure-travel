// Live Server serves static files only. Keep deployed and backend URLs relative.
if (location.port === '5500' && ['127.0.0.1', 'localhost'].includes(location.hostname)) {
  window.API_BASE_URL = 'http://127.0.0.1:5000';
}
window.API_BASE_URL = window.API_BASE_URL || '';
