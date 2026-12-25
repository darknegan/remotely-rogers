import { definePreset } from '@primeuix/themes';
import Aura from '@primeuix/themes/aura';

/** PrimeNG preset — Ozark maison: oxblood actions, sharp editorial corners. */
export const RemotelyRogersPreset = definePreset(Aura, {
  primitive: {
    borderRadius: {
      none: '0',
      xs: '0',
      sm: '0',
      md: '0',
      lg: '0',
      xl: '0',
    },
  },
  semantic: {
    primary: {
      50: '#f8eeee',
      100: '#edd8db',
      200: '#d7aeb3',
      300: '#b86d76',
      400: '#8e3944',
      500: '#6c2029',
      600: '#5c1b23',
      700: '#561920',
      800: '#3e1218',
      900: '#2b0c10',
      950: '#1a0709',
      color: 'light-dark(#6c2029, #b86d76)',
      contrastColor: 'light-dark(#f7f2e7, #1a0709)',
      hoverColor: 'light-dark(#882a34, #d7aeb3)',
      activeColor: 'light-dark(#561920, #edd8db)',
    },
    highlight: {
      background: 'light-dark(#f8eeee, color-mix(in srgb, #b86d76, transparent 84%))',
      focusBackground: 'light-dark(#edd8db, color-mix(in srgb, #b86d76, transparent 76%))',
      color: 'light-dark(#561920, rgba(255,255,255,.87))',
      focusColor: 'light-dark(#3e1218, rgba(255,255,255,.87))',
    },
  },
});
