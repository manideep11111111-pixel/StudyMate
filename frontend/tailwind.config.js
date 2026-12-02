/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Instrument Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        serif: ['Newsreader', 'Georgia', 'serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        desk: {
          950: '#12110f',
          900: '#161513',
          800: '#1c1a18',
          700: '#262421',
          600: '#312e2a',
        },
        ink: {
          primary: '#efe9de',
          secondary: '#aaa398',
          muted: '#8a847a',
        },
        accent: {
          DEFAULT: '#e09f3e',
          hover: '#eab056',
          muted: '#c8882b',
        },
        semantic: {
          positive: '#4cc38a',
          negative: '#e5484d',
        },
      },
      borderColor: {
        hairline: 'rgba(239, 233, 222, 0.08)',
        'hairline-strong': 'rgba(239, 233, 222, 0.16)',
      },
      transitionTimingFunction: {
        desk: 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
      boxShadow: {
        'inset-top': 'inset 0 1px 0 rgba(239, 233, 222, 0.08)',
        'modal': '0 16px 40px rgba(0, 0, 0, 0.45)',
      },
    },
  },
  plugins: [],
}
