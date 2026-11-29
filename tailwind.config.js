/** @type {import('tailwindcss').Config} */
// See contracts/tailwind-config-contract.md — every color/font/shadow value
// references a CSS custom property from src/styles/tokens.css directly
// (var(--role)), never a literal hex/rgb/hsl value. Plain hex custom
// properties, not the hsl(var(--x)) wrapping common in shadcn boilerplate —
// see the contract's Note for why that deviation is deliberate.
export default {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx}', './scripts/viteBootSkeletonPlugin.ts'],
  theme: {
    // the breakpoints, named once. Plain CSS media queries cannot read a custom property, so they write these same px
    // values; tests/unit/designTokens.test.ts fails on any media query whose width is not one of them.
    screens: {
      phone: '640px',
      md: '768px',
      compact: '820px',
      nav: '900px',
      band: '1100px',
      wide: '1240px',
      wider: '1380px',
      widest: '1480px',
    },
    extend: {
      colors: {
        background: 'var(--background)',
        foreground: 'var(--foreground)',
        card: { DEFAULT: 'var(--card)', foreground: 'var(--card-foreground)' },
        // 033-shadcn-default-theme: --popover is a new token this feature
        // adds (data-model.md §1) — shadcn's own Dialog/DropdownMenu
        // internals reference it in the real, current new-york-v4 source;
        // this app's own dialog.tsx/dropdown-menu.tsx currently reuse
        // --card instead, confirmed unaffected either way since --card
        // and --popover resolve to the same real value in both themes,
        // but exposed here for parity with the real registry source and
        // for the new form-input primitives (e.g. Select's own popover
        // content) that reference it directly.
        popover: { DEFAULT: 'var(--popover)', foreground: 'var(--popover-foreground)' },
        primary: { DEFAULT: 'var(--primary)', foreground: 'var(--primary-foreground)' },
        secondary: { DEFAULT: 'var(--secondary)', foreground: 'var(--secondary-foreground)' },
        muted: { DEFAULT: 'var(--muted)', foreground: 'var(--muted-foreground)' },
        accent: { DEFAULT: 'var(--accent)', foreground: 'var(--accent-foreground)' },
        destructive: { DEFAULT: 'var(--destructive)', foreground: 'var(--destructive-foreground)' },
        // 024-settings-modal-visual-redesign: new --success token pair
        // (tokens.css) needs its own entry here, same shape as
        // destructive above — Tailwind silently drops any utility class
        // (bg-success, text-success-foreground) with no matching color
        // key, it does not error, so this is required, not optional.
        success: { DEFAULT: 'var(--success)', foreground: 'var(--success-foreground)' },
        // 029-shadcn-chart-panel: the five new categorical chart-series
        // tokens (tokens.css), exposed the same way every other token is
        // — not strictly required for shadcn's own ChartConfig mechanism
        // (which references `var(--chart-N)` directly in JS, not via a
        // Tailwind utility class), but added for consistency with this
        // app's own established "every semantic token gets a Tailwind
        // color entry too" convention (--success's own precedent above).
        chart: {
          1: 'var(--chart-1)',
          2: 'var(--chart-2)',
          3: 'var(--chart-3)',
          4: 'var(--chart-4)',
          5: 'var(--chart-5)',
        },
        border: 'var(--border)',
        input: 'var(--input)',
        ring: 'var(--ring)',
        // 033-shadcn-default-theme: the sidebar's own real, dedicated
        // token set (data-model.md §1) — sidebar.tsx now references these
        // directly instead of reusing the app's main tokens (data-model.md
        // §4).
        sidebar: {
          DEFAULT: 'var(--sidebar)',
          foreground: 'var(--sidebar-foreground)',
          primary: 'var(--sidebar-primary)',
          'primary-foreground': 'var(--sidebar-primary-foreground)',
          accent: 'var(--sidebar-accent)',
          'accent-foreground': 'var(--sidebar-accent-foreground)',
          border: 'var(--sidebar-border)',
          ring: 'var(--sidebar-ring)',
        },
      },
      // the radius scale (tokens.css --radius-*): every corner in the app is one of these
      borderRadius: {
        xs: 'var(--radius-xs)',
        DEFAULT: 'var(--radius-base)',
        sm: 'var(--radius-sm)',
        md: 'var(--radius-md)',
        lg: 'var(--radius-lg)',
        xl: 'var(--radius-xl)',
        '2xl': 'var(--radius-2xl)',
        '3xl': 'var(--radius-3xl)',
        full: 'var(--radius-full)',
      },
      zIndex: {
        raised: 'var(--z-raised)',
        header: 'var(--z-header)',
        float: 'var(--z-float)',
        picker: 'var(--z-picker)',
        drawer: 'var(--z-drawer)',
        modal: 'var(--z-modal)',
        menu: 'var(--z-menu)',
        tooltip: 'var(--z-tooltip)',
      },
      borderWidth: {
        strong: 'var(--stroke-strong)',
      },
      backdropBlur: {
        glass: 'var(--blur-glass)',
        tip: 'var(--blur-tip)',
        scrim: 'var(--blur-scrim)',
      },
      // letter spacing and line height (tokens.css --tracking-*, --leading-*)
      letterSpacing: {
        tighter: 'var(--tracking-tighter)',
        tight: 'var(--tracking-tight)',
        normal: 'var(--tracking-normal)',
        wide: 'var(--tracking-wide)',
        wider: 'var(--tracking-wider)',
      },
      lineHeight: {
        none: 'var(--leading-none)',
        tight: 'var(--leading-tight)',
        snug: 'var(--leading-snug)',
        normal: 'var(--leading-normal)',
        relaxed: 'var(--leading-relaxed)',
      },
      // the type scale (tokens.css --text-*): size only, so a step never changes an element's line height
      fontSize: {
        caption: 'var(--text-caption)',
        meta: 'var(--text-meta)',
        body: 'var(--text-body)',
        title: 'var(--text-title)',
        section: 'var(--text-section)',
        'page-compact': 'var(--text-page-compact)',
        page: 'var(--text-page)',
        kpi: 'var(--text-kpi)',
        // Tailwind's own size names are folded onto the same steps (keeping their line heights)
        xs: ['var(--text-meta)', { lineHeight: '1rem' }],
        sm: ['var(--text-body)', { lineHeight: '1.25rem' }],
        base: ['var(--text-title)', { lineHeight: '1.5rem' }],
        lg: ['var(--text-section)', { lineHeight: '1.75rem' }],
        xl: ['var(--text-page-compact)', { lineHeight: '1.75rem' }],
        '2xl': ['var(--text-page)', { lineHeight: '2rem' }],
        '3xl': ['var(--text-page)', { lineHeight: '2.25rem' }],
      },
      fontFamily: {
        body: ['var(--font-body)'],
        heading: ['var(--font-heading)'],
        mono: ['var(--font-mono)'],
      },
      // the elevation scale (tokens.css): tiles, floating glass, pills, hairline rings and inset highlights
      boxShadow: {
        sm: 'var(--shadow-sm)',
        DEFAULT: 'var(--shadow-md)',
        md: 'var(--shadow-md)',
        lg: 'var(--shadow-lg)',
        tile: 'var(--sh1)',
        float: 'var(--sh2)',
        pill: 'var(--pill-on-shadow)',
        hairline: 'var(--shadow-hairline)',
        'inset-hi': 'var(--shadow-inset-hi)',
        'inset-line': 'var(--shadow-inset-line)',
        'brand-mark': 'var(--shadow-brand-mark)',
      },
    },
  },
  plugins: [],
}
