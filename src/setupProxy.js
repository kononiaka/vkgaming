const { createProxyMiddleware } = require('http-proxy-middleware');

/** Dev-only reverse proxy so browser calls to Matcherino APIs are same-origin (avoids CORS on localhost). */
module.exports = function setupMatcherinoDevProxy(app) {
    app.use(
        '/matcherino-proxy',
        createProxyMiddleware({
            target: 'https://api.matcherino.com',
            changeOrigin: true,
            secure: true,
            pathRewrite: {
                '^/matcherino-proxy': ''
            },
            logLevel: 'silent'
        })
    );
};
