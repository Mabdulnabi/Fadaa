/** The design tokens, measured against Gili (FADAA-GILI-SPEC.md) and then made ours.
 *
 * Two things are kept from the old shell on purpose and are not up for debate here: the sky the
 * island sits in, and Najm's eyes. Everything below is the furniture around them. The surface
 * modes are the one real idea in the system — the panel is either a solid plate, a lit sheet of
 * glass, or a pane you can almost see through, and every card inside has to answer to whichever
 * one is on. That is why the card colours are listed as a ladder rather than one value: a card
 * on glass cannot be the same card as one on black. */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // the panel itself, per surface mode
        plate: { DEFAULT: '#000', glass: '#18182085', clear: '#12121a5c' },
        // the ladder of surfaces inside it: 1 is a card, 2 is a control on a card
        s1: { DEFAULT: '#17171D', hi: '#1C1C22' },
        s2: { DEFAULT: '#23232A', hi: '#282830' },
        // the chrome: header buttons and other furniture. Opaque on purpose — a translucent
        // circle over a starfield picks up whatever star sits under it, and a row of buttons
        // each reading a different brightness looks broken rather than atmospheric.
        chrome: { DEFAULT: '#17171C', hi: '#23232A' },
        ink: { DEFAULT: '#F4F4F5', 2: '#E4E4E7', 3: '#A1A1AA' },
        accent: { DEFAULT: '#38BDF8', ring: '#38BDF866' },
        // Starlight Gold (--fd-gold). Najm's colour, and the prayer page's: the times are the
        // one thing here that is warm rather than instrumental.
        gold: '#E5A93C',
        // the same hue dark enough to read as text on the light prayer panel
        'gold-ink': '#8A5A05',
        ok: '#13FF00',
        warn: '#FBBF24',
        bad: '#FF453A',
        cam: '#34C759',
        mic: '#FF9F0A',
      },
      borderRadius: { surface: '24px', card: '16px', ctl: '12px' },
      boxShadow: {
        plate: '0 8px 32px rgba(0,0,0,.6)',
        'plate-glass': '0 16px 44px rgba(0,0,0,.68)',
        pager: '0 8px 24px rgba(0,0,0,.25), inset 0 1px 1px rgba(255,255,255,.2)',
        dot: '0 0 8px rgba(56,189,248,.5)',
      },
      spacing: { header: '76px', pager: '26px' },
      fontSize: {
        status: ['11px', { lineHeight: '1' }],
        title: ['18px', { lineHeight: '1.2', letterSpacing: '-0.01em', fontWeight: '600' }],
      },
      fontFamily: {
        // Thmanyah first, Cairo behind it. No third face anywhere in this app.
        sans: ['Thmanyah', 'Cairo', 'system-ui', 'sans-serif'],
        // Every Qur'anic line, without exception. The family name is the one style.css
        // registers the KFGQPC Hafs file under; it is not a system face and has no fallback
        // worth having, so the only entry behind it is the generic serif.
        quran: ['Nova Quran', 'serif'],
      },
      transitionTimingFunction: { out: 'cubic-bezier(.22,1,.36,1)' },
    },
  },
  plugins: [],
};
