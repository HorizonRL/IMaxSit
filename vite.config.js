import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths: the build works at a domain root (user.github.io)
  // or under any sub-path (user.github.io/repo/) without changes.
  base: './',
  build: {
    chunkSizeWarningLimit: 1200, // three.js + the worldwide theatre list
  },
});
