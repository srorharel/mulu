// Visual Israeli license plate widget.
// Colors are fixed to the Israeli plate standard (#FFE74A yellow, #1452AF EU strip).
// 1.5px border and box-shadow are the only inline styles — no Tailwind equivalent.
// size="sm" is the compact chip used inside list rows (no "IL" label: too small to read).
const SIZES = {
  md: { box: 'h-[38px]', strip: 'w-[14px]', num: 'px-[10px] text-[20px] tracking-[1.5px]', il: true },
  sm: { box: 'h-[26px]', strip: 'w-[10px]', num: 'px-[6px] text-[13px] tracking-[0.5px]',  il: false },
}

export default function IsraeliPlate({ number = '12-345-67', size = 'md' }) {
  const s = SIZES[size] ?? SIZES.md
  return (
    <div
      className={`inline-flex items-stretch ${s.box} rounded-[6px] bg-[#FFE74A] overflow-hidden font-mono shrink-0`}
      dir="ltr"
      style={{ border: '1.5px solid #2a2a2a', boxShadow: '0 1px 0 rgba(0,0,0,0.1)' }}
    >
      {/* Blue EU-style country strip */}
      <div className={`${s.strip} bg-[#1452AF] flex items-end justify-center pb-[4px]`}>
        {s.il && <span className="text-[7px] font-bold text-[#FFE74A] leading-none">IL</span>}
      </div>
      {/* Plate number — always LTR regardless of app locale */}
      <div className={`flex items-center justify-center font-extrabold text-[#1a1a1a] ${s.num}`} dir="ltr">
        {number}
      </div>
    </div>
  )
}
