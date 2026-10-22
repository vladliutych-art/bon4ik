import { useId } from 'react';

// Знак BON4IK: салатовая монета с монограммой B4.
export function LogoCoin({ size = 40 }: { size?: number }) {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 200 200" aria-hidden="true">
      <defs>
        <radialGradient id={id} cx="35%" cy="30%" r="80%">
          <stop offset="0" stopColor="#E4FF8A" />
          <stop offset=".55" stopColor="#C8F04B" />
          <stop offset="1" stopColor="#7FA81E" />
        </radialGradient>
      </defs>
      <circle cx="100" cy="106" r="92" fill="#6F9418" />
      <circle cx="100" cy="98" r="92" fill={`url(#${id})`} />
      <circle cx="100" cy="98" r="74" fill="none" stroke="#0C0E12" strokeOpacity=".18" strokeWidth="5" />
      <text
        x="100"
        y="126"
        textAnchor="middle"
        fontFamily="Unbounded, sans-serif"
        fontSize="80"
        fontWeight="800"
        letterSpacing="-4"
        fill="#0C0E12"
      >
        B4
      </text>
    </svg>
  );
}

export function Wordmark({ size = 22 }: { size?: number }) {
  return (
    <span className="logo" style={{ fontSize: size }}>
      BON<span>4</span>IK
    </span>
  );
}
