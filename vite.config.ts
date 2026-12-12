import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vitest/config";

// https://vite.dev/config/
export default defineConfig({
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: "serve",
  },
  plugins: [
    tailwindcss(),
    react(),
    babel({ presets: [reactCompilerPreset()] }),
  ],
  // El Worker del Motor se crea con `type: "module"`: el bundle debe ser ES.
  worker: {
    format: "es",
  },
  build: {
    // maplibre-gl ocupa ~1,1 MB minificado (300 kB gzip) en un solo módulo y no se puede
    // dividir más; el resto de chunks queda por debajo de 250 kB.
    chunkSizeWarningLimit: 1200,
    rolldownOptions: {
      output: {
        // Separa las librerías grandes del código de la app para cachearlas aparte.
        codeSplitting: {
          groups: [
            { name: "maplibre", test: /node_modules[\\/]maplibre-gl/ },
            { name: "aws-amplify", test: /node_modules[\\/](@aws-amplify|aws-amplify|@aws-sdk|@smithy)/ },
            { name: "react-vendor", test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
          ],
        },
      },
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    passWithNoTests: true,
    setupFiles: ["./src/test/setup.ts"],
  },
});
