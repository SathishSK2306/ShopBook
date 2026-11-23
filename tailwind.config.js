/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['Nunito', 'system-ui', 'sans-serif'] },
      colors: {
        ink: '#141a2e',
        muted: '#6b7280',
        page: '#f3f5fb',
        brand: { DEFAULT: '#2f4fd8', soft: '#e8edff' },
        good: { DEFAULT: '#16a36a', soft: '#e3f6ed' },
        warn: { DEFAULT: '#ef8a1f', soft: '#fff0e0' },
        bad: { DEFAULT: '#e5483f', soft: '#fde8e7' },
        violet: { DEFAULT: '#7c4ddb', soft: '#efe9fd' },
      },
      boxShadow: { card: '0 1px 2px rgba(20,26,46,.04), 0 4px 16px rgba(20,26,46,.05)' },
    },
  },
  plugins: [],
};
