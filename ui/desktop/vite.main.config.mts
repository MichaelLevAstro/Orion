import { defineConfig } from 'vite';

// https://vitejs.dev/config
export default defineConfig({
  define: {
    'process.env.GITHUB_OWNER': JSON.stringify(process.env.GITHUB_OWNER || 'aaif-orion'),
    'process.env.GITHUB_REPO': JSON.stringify(process.env.GITHUB_REPO || 'orion'),
    'process.env.ORION_BUNDLE_NAME': JSON.stringify(process.env.ORION_BUNDLE_NAME || 'Orion'),
  },
});
