/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/renderer/**/*.{html,ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['-apple-system', 'BlinkMacSystemFont', 'SF Pro Display', 'SF Pro Text', 'Helvetica Neue', 'Arial', 'sans-serif'],
      },
      colors: {
        bg: '#0d0d0f',
        surface: '#1c1c1e',
        elevated: '#2c2c2e',
        border: '#38383a',
        'text-primary': '#f5f5f7',
        'text-secondary': '#98989d',
        'text-muted': '#636366',
        accent: '#0a84ff',
        record: '#ff3b30',
        success: '#30d158',
      },
    },
  },
  plugins: [],
}
