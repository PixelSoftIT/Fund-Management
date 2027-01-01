/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        // Design tokens: the temple's yellow ("accent") mixed with white, with deep amber-brown ("brand")
        // for headings, buttons and the footer. To change the whole look, edit these hex values.
        brand: { DEFAULT: '#3B2A0A', dark: '#241806', light: '#5A4116' },
        accent: { DEFAULT: '#F5B81C', dark: '#8F6200', light: '#FFD866' },
        // "teal" is the secondary accent for status text and small highlights (now a soft blue, not green)
        teal: { DEFAULT: '#2F6E9E', dark: '#1F4E73', light: '#5B97C4' },
        ivory: '#FFFFFF',
        paper: '#FFFDF7',
        sand: '#FFF6D6',
        ink: '#2A2418',
      },
      fontFamily: {
        display: ['Fraunces', 'serif'],
        body: ['Inter', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
