/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          950: '#070C17',
          900: '#0B1220',
          850: '#0F182B',
          800: '#13203A',
          700: '#1C2E52',
          600: '#274070',
        },
        electric: {
          400: '#60A5FA',
          500: '#3B82F6',
          600: '#2563EB',
          700: '#1D4ED8',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        display: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        soft: '0 8px 30px -12px rgba(11, 18, 32, 0.14)',
        card: '0 12px 40px -18px rgba(11, 18, 32, 0.22)',
        glow: '0 0 0 1px rgba(59, 130, 246, 0.22), 0 16px 36px -14px rgba(37, 99, 235, 0.28)',
      },
    },
  },
  plugins: [],
};

