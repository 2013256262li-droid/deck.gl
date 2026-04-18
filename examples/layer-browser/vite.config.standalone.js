import {defineConfig} from 'vite';
import {join} from 'path';

/** https://vitejs.dev/config/ */
export default defineConfig({
  server: {
    open: true,
    port: 8080,
    host: 'localhost'
  },
  optimizeDeps: {
    esbuildOptions: {
      target: 'es2022'
    }
  },
  define: {
    'process.env.GoogleMapsAPIKey': JSON.stringify(''),
    'process.env.GoogleMapsMapId': JSON.stringify(''),
    'process.env.MapboxAccessToken': JSON.stringify('')
  }
});
