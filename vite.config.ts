import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";

export default defineConfig({
    // pake path relatif biar langsung jalan di GitHub Pages subpath atau local preview
    base: "./",
    plugins: [svelte()],
    build: {
        outDir: "dist",
        sourcemap: false,
        target: "es2022",
        rollupOptions: {
            output: {
                manualChunks: {
                    three: ["three"],
                },
            },
        },
    },
});
