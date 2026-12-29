import { defineConfig } from "vite";
// base を相対にして、サブフォルダでも Vercel でも同じビルドが動くようにする
export default defineConfig({ base: "./" });
