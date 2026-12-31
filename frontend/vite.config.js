import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{js,jsx}"],
    // Tests live next to the module they cover, because a test two directories
    // away from its subject is a test nobody opens when they change the
    // subject.
    globals: false,
    restoreMocks: true,
  },
});
