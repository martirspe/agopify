module.exports = {
  '^/api/v1/console-assistant/public/reply$': {
    target: process.env.AGO_DEV_API_ORIGIN || 'http://localhost:3100',
    changeOrigin: true,
  },
};
