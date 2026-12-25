import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: {
          50: "#ecf6f1",
          100: "#d3eadf",
          200: "#a9d6c2",
          300: "#77bd9f",
          400: "#409d79",
          500: "#1b7f5c",
          600: "#096B4A",
          700: "#07583d",
          800: "#064631",
          900: "#053627",
        },
      },
    },
  },
  plugins: [],
};
export default config;
