import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { trajectoryDataPlugin } from './server/trajectoryData.js'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    trajectoryDataPlugin({
      dataPath: process.env.TRAJECTORY_DATA_PATH,
      evalDir: process.env.TRAJECTORY_EVAL_DIR,
    }),
  ],
})
