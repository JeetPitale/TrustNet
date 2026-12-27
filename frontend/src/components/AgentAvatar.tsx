import React from 'react';
import type { AgentClass, AgentDNA } from '../types/trustnet';

interface Props {
  agent: Pick<
    AgentDNA,
    'id' | 'avatarSeed' | 'accentHex' | 'agentClass' | 'rank' | 'isQuarantined' | 'isSyntheticAdversary' | 'name'
  >;
  size?: number;
  className?: string;
}

interface PortraitTheme {
  backdrop: string;
  hair: string;
  hairShade: string;
  skin: string;
  outfit: string;
  outfitShade: string;
  shirt: string;
  drawstrings?: boolean;
  accessory: 'round-glasses' | 'square-glasses' | 'headphones' | 'goggles' | 'cap' | 'headband' | 'visor';
  accessoryColor: string;
  hairStyle: 'fluffy-white' | 'swept' | 'bob' | 'spiky';
}

function resolvePortrait(agent: Props['agent']): PortraitTheme {
  if (agent.id === 'agent-paradox') {
    return {
      backdrop: '#D5F6E3',
      hair: '#FFFFFF',
      hairShade: '#CBD5E1',
      skin: '#FFE0C4',
      outfit: '#1F6D45',
      outfitShade: '#155233',
      shirt: '#FFFFFF',
      drawstrings: true,
      accessory: 'round-glasses',
      accessoryColor: '#0A0A0A',
      hairStyle: 'fluffy-white',
    };
  }
  if (agent.id === 'agent-atlas-research') {
    return {
      backdrop: '#D3F7FA',
      hair: '#7C3E18',
      hairShade: '#4B230D',
      skin: '#FAD4B6',
      outfit: '#D97706',
      outfitShade: '#B45309',
      shirt: '#FFFFFF',
      drawstrings: false,
      accessory: 'goggles',
      accessoryColor: '#00E5F0',
      hairStyle: 'swept',
    };
  }
  if (agent.id === 'agent-nova-scout') {
    return {
      backdrop: '#CCFBF1',
      hair: '#0284C7',
      hairShade: '#0369A1',
      skin: '#FFE0C4',
      outfit: '#0EA5E9',
      outfitShade: '#0369A1',
      shirt: '#F5FF00',
      accessory: 'goggles',
      accessoryColor: '#F5FF00',
      hairStyle: 'spiky',
    };
  }
  if (agent.id === 'agent-lyra-arch') {
    return {
      backdrop: '#FFE1F1',
      hair: '#FF77BD',
      hairShade: '#DB2777',
      skin: '#FFE0C4',
      outfit: '#FFFFFF',
      outfitShade: '#E2E8F0',
      shirt: '#FF77BD',
      accessory: 'headphones',
      accessoryColor: '#0A0A0A',
      hairStyle: 'bob',
    };
  }
  if (agent.id === 'agent-quanta-calc') {
    return {
      backdrop: '#FEF9C3',
      hair: '#2563EB',
      hairShade: '#1E3A8A',
      skin: '#FAD4B6',
      outfit: '#2563EB',
      outfitShade: '#1D4ED8',
      shirt: '#F5FF00',
      accessory: 'goggles',
      accessoryColor: '#00E5F0',
      hairStyle: 'swept',
    };
  }
  if (agent.id === 'agent-ledger-prime') {
    return {
      backdrop: '#F3E8FF',
      hair: '#7E22CE',
      hairShade: '#581C87',
      skin: '#FFE0C4',
      outfit: '#EAB308',
      outfitShade: '#CA8A04',
      shirt: '#FFFFFF',
      accessory: 'square-glasses',
      accessoryColor: '#0A0A0A',
      hairStyle: 'bob',
    };
  }
  if (agent.id === 'agent-forge-core') {
    return {
      backdrop: '#FFEDD5',
      hair: '#EA580C',
      hairShade: '#9A3412',
      skin: '#F5C6A5',
      outfit: '#F97316',
      outfitShade: '#C2410C',
      shirt: '#FFFFFF',
      accessory: 'cap',
      accessoryColor: '#F5FF00',
      hairStyle: 'swept',
    };
  }
  if (agent.id === 'agent-sentinel-verify') {
    return {
      backdrop: '#FCE7F3',
      hair: '#18181B',
      hairShade: '#09090B',
      skin: '#FFE0C4',
      outfit: '#1F2937',
      outfitShade: '#111827',
      shirt: '#FF4D6D',
      accessory: 'headband',
      accessoryColor: '#FF4D6D',
      hairStyle: 'spiky',
    };
  }
  if (agent.id === 'agent-aegis-audit') {
    return {
      backdrop: '#DCFCE7',
      hair: '#475569',
      hairShade: '#1E293B',
      skin: '#FAD4B6',
      outfit: '#0F172A',
      outfitShade: '#020617',
      shirt: '#7BFFB1',
      accessory: 'visor',
      accessoryColor: '#7BFFB1',
      hairStyle: 'swept',
    };
  }
  if (agent.isSyntheticAdversary) {
    return {
      backdrop: '#FFE4E6',
      hair: '#18181B',
      hairShade: '#09090B',
      skin: '#E5E7EB',
      outfit: agent.id === 'agent-mirage-spec' ? '#D97706' : '#BE123C',
      outfitShade: '#881337',
      shirt: '#FF4D6D',
      accessory: 'visor',
      accessoryColor: '#FF4D6D',
      hairStyle: 'spiky',
    };
  }

  const classFallbacks: Record<AgentClass, string> = {
    Scout: '#00E5F0',
    Architect: '#D4BBFF',
    Engineer: '#F5FF00',
    Guardian: '#7BFFB1',
    Analyst: '#FFE066',
  };

  return {
    backdrop: classFallbacks[agent.agentClass] || '#00E5F0',
    hair: '#334155',
    hairShade: '#0F172A',
    skin: '#FFE0C4',
    outfit: '#1E293B',
    outfitShade: '#0F172A',
    shirt: '#00E5F0',
    accessory: 'square-glasses',
    accessoryColor: '#0A0A0A',
    hairStyle: 'swept',
  };
}

/**
 * Illustrated voxel-anime bust portraits for Mission Squad cards, Station Inspector, and Trust Passports.
 */
export const AgentAvatar: React.FC<Props> = ({ agent, size = 48, className = '' }) => {
  const p = resolvePortrait(agent);
  const bg = agent.isQuarantined ? '#FF4D6D' : p.backdrop;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      {/* Offset Neo-Brutalist Shadow & Outer Border */}
      <rect x="4" y="4" width="58" height="58" fill="#0A0A0A" />
      <rect x="0" y="0" width="58" height="58" fill={bg} stroke="#0A0A0A" strokeWidth="3.5" />

      {/* Back Hair Volume */}
      {p.hairStyle === 'fluffy-white' ? (
        <path
          d="M11 24 L8 15 L15 11 L21 5 L28 9 L35 4 L41 10 L49 12 L48 23 L51 29 L45 36 L14 36 L8 30 Z"
          fill={p.hairShade}
          stroke="#0A0A0A"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
      ) : p.hairStyle === 'bob' ? (
        <path
          d="M12 18 Q12 8 29 8 Q46 8 46 18 L48 40 L10 40 Z"
          fill={p.hairShade}
          stroke="#0A0A0A"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
      ) : (
        <path
          d="M12 20 L10 12 L20 9 L29 6 L40 9 L48 15 L45 29 L13 29 Z"
          fill={p.hairShade}
          stroke="#0A0A0A"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
      )}

      {/* Shoulders & Hoodie / Suit */}
      <path
        d="M8 57 L10 44 Q14 40 29 40 Q44 40 48 44 L50 57 Z"
        fill={p.outfit}
        stroke="#0A0A0A"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      {/* Shirt V-neck / Collar */}
      <polygon points="22,40 36,40 29,55" fill={p.shirt} stroke="#0A0A0A" strokeWidth="2" />
      {/* Draped Hoodie Collar / Trim */}
      <path
        d="M15 41 L21 47 L23 41 M43 41 L37 47 L35 41"
        fill={p.outfitShade}
        stroke="#0A0A0A"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {p.drawstrings && (
        <>
          <line x1="25" y1="45" x2="25" y2="54" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
          <line x1="33" y1="45" x2="33" y2="54" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
        </>
      )}

      {/* Neck & Face */}
      <rect x="24" y="36" width="10" height="6" fill={p.skin} stroke="#0A0A0A" strokeWidth="2" />
      <rect
        x="16"
        y="17"
        width="26"
        height="22"
        rx="4"
        fill={p.skin}
        stroke="#0A0A0A"
        strokeWidth="2.6"
      />

      {/* Eyes / Quarantine Marks */}
      {agent.isQuarantined ? (
        <g stroke="#0A0A0A" strokeWidth="2.6" strokeLinecap="round">
          <line x1="20" y1="24" x2="25" y2="29" />
          <line x1="25" y1="24" x2="20" y2="29" />
          <line x1="33" y1="24" x2="38" y2="29" />
          <line x1="38" y1="24" x2="33" y2="29" />
          <line x1="25" y1="34" x2="33" y2="34" />
        </g>
      ) : (
        <>
          <rect x="21" y="24" width="3.5" height="5" rx="1.5" fill="#0A0A0A" />
          <circle cx="22.2" cy="25.5" r="1" fill="#FFFFFF" />
          <rect x="33.5" y="24" width="3.5" height="5" rx="1.5" fill="#0A0A0A" />
          <circle cx="34.7" cy="25.5" r="1" fill="#FFFFFF" />
          <path d="M26 34 Q29 36 32 34" fill="none" stroke="#0A0A0A" strokeWidth="2" strokeLinecap="round" />
        </>
      )}

      {/* Sculpted Fluffy Front Hair & Tapered Locks */}
      {p.hairStyle === 'fluffy-white' ? (
        <path
          d="M13 24 L11 16 L18 13 L21 7 L27 11 L34 6 L39 11 L47 13 L45 24 L40 19 L36 23 L32 18 L28 24 L23 19 L18 22 Z"
          fill={p.hair}
          stroke="#0A0A0A"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
      ) : p.hairStyle === 'spiky' ? (
        <path
          d="M14 23 L13 13 L20 15 L25 8 L31 13 L38 7 L43 14 L46 23 L39 18 L32 21 L26 17 L20 21 Z"
          fill={p.hair}
          stroke="#0A0A0A"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
      ) : (
        <path
          d="M15 24 L15 12 Q29 8 43 12 L43 24 L37 19 L29 22 L21 18 Z"
          fill={p.hair}
          stroke="#0A0A0A"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
      )}

      {/* Signature Glasses / Goggles / Accessories */}
      {p.accessory === 'round-glasses' && (
        <g stroke="#0A0A0A" strokeWidth="2.2" fill="none">
          <circle cx="22.8" cy="27" r="5" />
          <circle cx="35.2" cy="27" r="5" />
          <line x1="27.8" y1="27" x2="30.2" y2="27" />
        </g>
      )}
      {p.accessory === 'square-glasses' && (
        <g stroke="#0A0A0A" strokeWidth="2.2" fill="none">
          <rect x="17.5" y="22.5" width="9.5" height="8" rx="1.5" />
          <rect x="31" y="22.5" width="9.5" height="8" rx="1.5" />
          <line x1="27" y1="26" x2="31" y2="26" />
        </g>
      )}
      {p.accessory === 'goggles' && (
        <g>
          <rect x="15" y="13" width="28" height="6.5" rx="2" fill="#0A0A0A" />
          <rect x="17.5" y="14.5" width="9.5" height="3.8" rx="1" fill={p.accessoryColor} />
          <rect x="31" y="14.5" width="9.5" height="3.8" rx="1" fill={p.accessoryColor} />
        </g>
      )}
      {p.accessory === 'headphones' && (
        <g>
          <path d="M13 24 Q13 9 29 9 Q45 9 45 24" fill="none" stroke="#0A0A0A" strokeWidth="3.2" />
          <rect x="10.5" y="21" width="5" height="10" rx="2" fill="#FF77BD" stroke="#0A0A0A" strokeWidth="2" />
          <rect x="42.5" y="21" width="5" height="10" rx="2" fill="#FF77BD" stroke="#0A0A0A" strokeWidth="2" />
        </g>
      )}
      {p.accessory === 'cap' && (
        <g>
          <path d="M15 17 Q29 8 43 17 Z" fill={p.outfit} stroke="#0A0A0A" strokeWidth="2.2" />
          <rect x="15" y="16" width="32" height="3.5" rx="1.5" fill={p.accessoryColor} stroke="#0A0A0A" strokeWidth="2" />
        </g>
      )}
      {p.accessory === 'headband' && (
        <path
          d="M15 18 L43 18 L48 22 L43 22 L15 21 Z"
          fill={p.accessoryColor}
          stroke="#0A0A0A"
          strokeWidth="1.8"
        />
      )}
      {p.accessory === 'visor' && (
        <rect
          x="17"
          y="23"
          width="24"
          height="5.5"
          rx="1.5"
          fill={p.accessoryColor}
          stroke="#0A0A0A"
          strokeWidth="2"
        />
      )}
    </svg>
  );
};
