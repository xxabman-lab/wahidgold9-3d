/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx,js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Segoe UI"', '"Noto Sans Arabic"', '"Cairo"', '"Tajawal"', 'Tahoma', 'Arial', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'monospace']
      },
      colors: {
        tac: {
          bg: '#060b14',
          panel: '#0d1526',
          card: '#121d33',
          cardHover: '#172542',
          border: '#1f3050',
          cyan: '#06b6d4',
          amber: '#f59e0b',
          gold: '#fbbf24',
          emerald: '#10b981',
          violet: '#a855f7',
          crimson: '#ef4444'
        }
      },
      boxShadow: {
        'glow-cyan': '0 0 18px rgba(6, 182, 212, 0.22)',
        'glow-amber': '0 0 18px rgba(245, 158, 11, 0.22)',
        'glow-emerald': '0 0 18px rgba(16, 185, 129, 0.22)'
      }
    }
  },
  plugins: []
};
