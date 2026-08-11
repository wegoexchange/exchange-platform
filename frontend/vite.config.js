import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
const allowedHosts = [
    "localhost",
    "127.0.0.1",
    "wego.exchange",
    "www.wego.exchange",
    ".wego.exchange",
];
const envPort = (value, fallback) => {
    const port = Number(value);
    return Number.isInteger(port) && port > 0 ? port : fallback;
};
export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, process.cwd(), "VITE_");
    const apiProxyTarget = env.VITE_API_PROXY_TARGET || "http://localhost:5000";
    const host = env.VITE_DEV_SERVER_HOST || "localhost";
    const previewHost = env.VITE_PREVIEW_HOST || host;
    return {
        plugins: [react()],
        server: {
            host,
            port: envPort(env.VITE_DEV_SERVER_PORT, 3000),
            strictPort: true,
            proxy: {
                "/api": {
                    target: apiProxyTarget,
                    changeOrigin: true,
                    secure: env.VITE_API_PROXY_SECURE !== "false",
                },
            },
            allowedHosts,
        },
        preview: {
            host: previewHost,
            port: envPort(env.VITE_PREVIEW_PORT, 3000),
            strictPort: true,
        },
        build: {
            rolldownOptions: {
                checks: {
                    pluginTimings: false,
                },
            },
        },
    };
});
