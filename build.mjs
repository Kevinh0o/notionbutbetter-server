// Bundles src/ (React) into public/ (static site served by Vercel). Usage: node build.mjs [--watch]
import * as esbuild from 'esbuild'
import fs from 'node:fs'

fs.mkdirSync('public', { recursive: true })
fs.copyFileSync('renderer/index.html', 'public/index.html')
const options = {
  entryPoints: ['src/main.jsx'],
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  outfile: 'public/app.bundle.js',
  loader: { '.js': 'jsx', '.woff2': 'dataurl', '.woff': 'dataurl', '.ttf': 'dataurl' },
  jsx: 'automatic',
  minify: true,
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'info'
}
if (process.argv.includes('--watch')) {
  const ctx = await esbuild.context(options)
  await ctx.watch()
  console.log('watching src/ ...')
} else {
  await esbuild.build(options)
}
