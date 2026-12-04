// Built-in illustrations for gallery items whose image_url looks like "art:<family>:<variant>".
// Real photos can replace them later: any normal URL in gallery_items.image_url is shown as an <img>.
export default function GalleryArt({ spec, className }: { spec: string; className?: string }) {
  const [, family, v] = spec.split(":");
  const dark = v === "1";
  const bg = dark ? "#1c1917" : "#f5f5f4";
  const fg = dark ? "#fafaf9" : "#1c1917";
  const ac = "#ea580c";
  const font = "Arial, Helvetica, sans-serif";

  return (
    <svg viewBox="0 0 400 300" className={className} role="img" aria-label={`${family} illustration`}>
      <rect width="400" height="300" fill={bg} />

      {family === "labels" && (
        <g fontFamily={font} fontWeight="700" textAnchor="middle">
          <g transform="rotate(-8 200 150)">
            <rect x="70" y="90" width="150" height="90" rx="14" fill={ac} />
            <text x="145" y="143" fontSize="26" fill="#fff">LABEL</text>
          </g>
          <g transform="rotate(6 200 150)">
            <rect x="190" y="130" width="140" height="84" rx="14" fill={fg} />
            <text x="260" y="180" fontSize="22" fill={bg}>STICKER</text>
          </g>
        </g>
      )}

      {family === "numbers" && (
        <g fontFamily={font} textAnchor="middle">
          <rect x="100" y="40" width="200" height="220" rx="10" fill="#fff" stroke={fg} strokeWidth="3" />
          <rect x="100" y="40" width="200" height="46" rx="10" fill={ac} />
          <text x="200" y="72" fontSize="20" fontWeight="700" fill="#fff">RACE DAY</text>
          <text x="200" y="195" fontSize="72" fontWeight="800" fill="#1c1917">1042</text>
          {[[116, 56], [284, 56], [116, 244], [284, 244]].map(([cx, cy]) => (
            <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="5" fill={bg} />
          ))}
        </g>
      )}

      {family === "mtb" && (
        <g fontFamily={font} textAnchor="middle">
          <rect x="80" y="50" width="240" height="200" rx="46" fill={ac} />
          <rect x="170" y="62" width="60" height="14" rx="7" fill={bg} />
          <text x="200" y="180" fontSize="96" fontWeight="800" fill="#fff">27</text>
        </g>
      )}

      {family === "stamps" && (
        <g fontFamily={font} textAnchor="middle">
          <circle cx="200" cy="140" r="86" fill="none" stroke={ac} strokeWidth="8" />
          <circle cx="200" cy="140" r="66" fill="none" stroke={ac} strokeWidth="3" />
          <text x="200" y="150" fontSize="26" fontWeight="800" fill={ac}>APPROVED</text>
          <rect x="150" y="238" width="100" height="26" rx="6" fill={fg} />
        </g>
      )}

      {family === "trophies" && (
        <g fontFamily={font} textAnchor="middle">
          <rect x="70" y="60" width="260" height="180" rx="10" fill={dark ? "#44403c" : "#78350f"} />
          <rect x="86" y="76" width="228" height="148" rx="6" fill="#d6a756" />
          <text x="200" y="128" fontSize="40" fill="#1c1917">★</text>
          <text x="200" y="168" fontSize="24" fontWeight="700" fill="#1c1917">CHAMPION</text>
          <text x="200" y="196" fontSize="14" fill="#1c1917">Engraved plaque</text>
        </g>
      )}

      {family === "laser" && (
        <g>
          <rect x="60" y="50" width="280" height="200" rx="8" fill="none" stroke={ac} strokeWidth="2" strokeDasharray="8 6" />
          <circle cx="150" cy="150" r="58" fill={ac} />
          <circle cx="150" cy="150" r="18" fill={bg} />
          {[0, 60, 120, 180, 240, 300].map((a) => (
            <circle
              key={a}
              cx={150 + 36 * Math.cos((a * Math.PI) / 180)}
              cy={150 + 36 * Math.sin((a * Math.PI) / 180)}
              r="6"
              fill={bg}
            />
          ))}
          <polygon points="250,100 310,100 280,200" fill={fg} />
        </g>
      )}
    </svg>
  );
}
