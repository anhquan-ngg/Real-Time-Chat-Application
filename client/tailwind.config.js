import animate from 'tailwindcss-animate';

const token = (name) => `hsl(var(--${name}) / <alpha-value>)`;
const surface = (name) => ({ DEFAULT: token(name), foreground: token(`${name}-foreground`) });

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
      },
      colors: {
        background: token('background'),
        foreground: token('foreground'),
        card: surface('card'),
        popover: surface('popover'),
        primary: surface('primary'),
        secondary: surface('secondary'),
        muted: surface('muted'),
        accent: surface('accent'),
        destructive: surface('destructive'),
        border: token('border'),
        input: token('input'),
        ring: token('ring'),
        link: token('link'),
        selection: token('selection'),
        'bubble-own': token('bubble-own'),
        'bubble-other': token('bubble-other'),
        scrim: token('scrim'),
        'avatar-rose': token('avatar-rose'),
        'avatar-yellow': token('avatar-yellow'),
        'avatar-mint': token('avatar-mint'),
        'avatar-blue': token('avatar-blue'),
      },
    },
  },
  plugins: [animate],
};
