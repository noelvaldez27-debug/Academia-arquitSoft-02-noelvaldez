import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    __ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS__: JSON.stringify(
      process.env.ENTREGAS_ADMINISTRATIVAS_PDF_HABILITADAS === 'true' ? 'true' : 'false',
    ),
    __DEMO_ACADEMICO_HABILITADO__: JSON.stringify(
      process.env.DEMO_ACADEMICO_HABILITADO === 'true' ? 'true' : 'false',
    ),
  },
  server: {
    proxy: { '/api': process.env.FRONTEND_API_LOCAL ?? 'http://127.0.0.1:3000' },
  },
});
