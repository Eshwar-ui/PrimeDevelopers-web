/**
 * What a property shows until it has a photograph: the front of a two-storey
 * building as a measured drawing, with "Coming soon" on it.
 *
 * A drawing on purpose. The alternatives were an empty dark box, which reads as a
 * picture that failed, or a photograph of some other building.
 *
 * Fills its nearest positioned ancestor. `variant="hero"` keeps to the right-hand
 * side, clear of the property's name; `card` puts the words over the drawing;
 * `thumb` is the drawing alone, for a spot too small to read words in.
 */
const LEFT = 90
const BAY = 128
const GROUND = 520
const FLOOR = 372
const ROOF = 236
// Bays whose front stands up above the roofline.
const RAISED = new Set([0, 3, 4, 7])
const BAYS = Array.from({ length: 8 }, (_, i) => ({ x: LEFT + i * BAY, top: RAISED.has(i) ? ROOF - 38 : ROOF }))
const RIGHT = LEFT + BAYS.length * BAY

export default function PropertyPlaceholder({ variant = 'card', label = 'Coming soon' }) {
  const hero = variant === 'hero'
  return (
    <div className="absolute inset-0 overflow-hidden bg-void">
      <div className="absolute inset-0 bg-[radial-gradient(90%_120%_at_72%_100%,rgba(0,115,164,0.34)_0%,rgba(0,115,164,0.08)_52%,transparent_78%)]" />
      <svg
        aria-hidden
        viewBox="0 0 1200 640"
        preserveAspectRatio={hero ? 'xMaxYMid slice' : 'xMidYMax slice'}
        fill="none"
        className={hero ? 'absolute inset-y-0 right-0 h-full w-full opacity-60 lg:w-[78%]' : 'absolute inset-0 size-full opacity-80'}
      >
        <g stroke="#6cb9df" strokeOpacity="0.1">
          {Array.from({ length: 25 }, (_, i) => <path key={`v${i}`} d={`M${i * 50} 0V640`} />)}
          {Array.from({ length: 13 }, (_, i) => <path key={`h${i}`} d={`M0 ${i * 50 + 20}H1200`} />)}
        </g>
        <g stroke="#6cb9df" strokeWidth="2" strokeLinejoin="round">
          {BAYS.map(({ x, top }) => (
            <g key={x}>
              <path d={`M${x} ${GROUND}V${top}H${x + BAY}V${GROUND}`} />
              <path d={`M${x} ${top + 12}H${x + BAY}`} strokeOpacity="0.55" />
              {/* Offices above */}
              <path strokeOpacity="0.8" d={`M${x + 20} ${FLOOR - 28}V${ROOF + 30}H${x + BAY - 20}V${FLOOR - 28}ZM${x + 49} ${ROOF + 30}V${FLOOR - 28}M${x + BAY - 49} ${ROOF + 30}V${FLOOR - 28}`} />
              {/* Storefronts below: sign band, awning, glazing and door */}
              <path strokeOpacity="0.8" d={`M${x} ${FLOOR}H${x + BAY}M${x + 14} ${FLOOR + 34}H${x + BAY - 14}L${x + BAY - 6} ${FLOOR + 52}H${x + 6}Z`} />
              <path strokeOpacity="0.8" d={`M${x + 14} ${FLOOR + 52}V${GROUND}M${x + BAY - 14} ${FLOOR + 52}V${GROUND}M${x + 50} ${FLOOR + 52}V${GROUND}M${x + 84} ${FLOOR + 52}V${GROUND}M${x + 14} ${GROUND - 20}H${x + 50}M${x + 84} ${GROUND - 20}H${x + BAY - 14}`} />
            </g>
          ))}
          <path strokeWidth="3" d={`M0 ${GROUND}H1200`} />
        </g>
        {/* Dimension line, in the brand's saffron */}
        <g stroke="#fca42e" strokeWidth="2">
          <path d={`M${LEFT} 160H${RIGHT}`} />
          {[LEFT, LEFT + BAY * 4, RIGHT].map((x) => <path key={x} d={`M${x} 148V172M${x - 8} 168L${x + 8} 152`} />)}
        </g>
      </svg>
      {hero ? (
        <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(12,21,27,0.96)_0%,rgba(12,21,27,0.72)_34%,transparent_70%),linear-gradient(0deg,rgba(12,21,27,0.8)_0%,transparent_42%)]" />
      ) : variant === 'thumb' ? null : (
        <span className="absolute inset-0 grid place-items-center bg-void/35 px-3 text-center font-display text-[1.05rem] md:px-6 md:text-[clamp(1.5rem,2.4vw,2.1rem)] font-bold leading-tight tracking-[-0.02em] text-white">
          {label}
        </span>
      )}
    </div>
  )
}
