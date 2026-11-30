import React from 'react';
import type { TeamChatGroup } from '../data/footballData';

interface TeamLogoAvatarProps {
  team: TeamChatGroup;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  showOnlineDot?: boolean;
  className?: string;
}

const SIZE_MAP: Record<NonNullable<TeamLogoAvatarProps['size']>, string> = {
  xs: 'w-8 h-8',
  sm: 'w-10 h-10',
  md: 'w-12 h-12',
  lg: 'w-14 h-14',
  xl: 'w-20 h-20',
};

const DOT_SIZE_MAP: Record<NonNullable<TeamLogoAvatarProps['size']>, string> = {
  xs: 'w-2.5 h-2.5 border-[1.5px]',
  sm: 'w-3 h-3 border-2',
  md: 'w-3.5 h-3.5 border-2',
  lg: 'w-3.5 h-3.5 border-2',
  xl: 'w-4 h-4 border-2',
};

export const TeamLogoAvatar: React.FC<TeamLogoAvatarProps> = ({
  team,
  size = 'lg',
  showOnlineDot = false,
  className = '',
}) => {
  const renderCrestArt = () => {
    switch (team.id) {
      case 'g_arsenal':
        return (
          <svg viewBox="0 0 64 64" className="w-full h-full">
            <circle cx="32" cy="32" r="30" fill="#EF0107" stroke="#9C824A" strokeWidth="3.5" />
            <circle cx="32" cy="32" r="25.5" fill="none" stroke="#FFFFFF" strokeWidth="1.5" opacity="0.9" />
            {/* Inner shield */}
            <path
              d="M32 10 L50 17 V32 C50 44 41 52 32 56 C23 52 14 44 14 32 V17 Z"
              fill="#B91C1C"
              stroke="#FDE047"
              strokeWidth="1.8"
            />
            {/* Royal Gold Arch */}
            <path d="M22 18 Q32 12 42 18" fill="none" stroke="#FDE047" strokeWidth="2.2" strokeLinecap="round" />
            {/* Classic Cannon Emblem */}
            <rect x="19" y="29" width="24" height="5.5" rx="2.7" fill="#FFFFFF" transform="rotate(-7 31 31)" />
            <circle cx="19" cy="32.5" r="2.8" fill="#FDE047" />
            <path d="M26 35 L40 38 L42 41 L24 38 Z" fill="#FDE047" />
            <circle cx="32" cy="39" r="6.8" fill="#B91C1C" stroke="#FFFFFF" strokeWidth="2.5" />
            <circle cx="32" cy="39" r="2.2" fill="#FDE047" />
          </svg>
        );

      case 'g_mancity':
        return (
          <svg viewBox="0 0 64 64" className="w-full h-full">
            <circle cx="32" cy="32" r="30" fill="#6CABDD" stroke="#1C2C5B" strokeWidth="3.5" />
            <circle cx="32" cy="32" r="24" fill="#FFFFFF" stroke="#6CABDD" strokeWidth="1.5" />
            {/* Inner Sky Shield */}
            <path
              d="M20 17 H44 V33 C44 42 38 48 32 51 C26 48 20 42 20 33 Z"
              fill="#6CABDD"
              stroke="#1C2C5B"
              strokeWidth="1.8"
            />
            {/* Gold Sailing Ship */}
            <path d="M25 27 H39 L37 31 H27 Z" fill="#FFC659" />
            <path d="M32 18 V27 M28 21 L32 19 L36 21" stroke="#FFC659" strokeWidth="1.8" strokeLinecap="round" />
            <path d="M27 25 Q32 21 37 25 Z" fill="#FFFFFF" />
            {/* Three diagonal rivers */}
            <path d="M22 36 L34 48 M25 34 L38 47 M30 34 L42 45" stroke="#1C2C5B" strokeWidth="2.2" />
            {/* Red Rose Accent */}
            <circle cx="32" cy="38" r="4.2" fill="#E11D48" stroke="#FFFFFF" strokeWidth="1.2" />
            <circle cx="32" cy="38" r="1.4" fill="#FFC659" />
          </svg>
        );

      case 'g_liverpool':
        return (
          <svg viewBox="0 0 64 64" className="w-full h-full">
            <circle cx="32" cy="32" r="30" fill="#C8102E" stroke="#F6EB61" strokeWidth="3.2" />
            <circle cx="32" cy="32" r="25.5" fill="none" stroke="#00B2A9" strokeWidth="2" />
            {/* Shankly Gate Arch */}
            <path d="M18 22 Q32 10 46 22" fill="none" stroke="#F6EB61" strokeWidth="2.4" strokeLinecap="round" />
            {/* Eternal Flames on left and right */}
            <path d="M16 40 C14 34 17 30 19 27 C21 31 22 36 18 41 Z" fill="#FACC15" />
            <path d="M48 40 C50 34 47 30 45 27 C43 31 42 36 46 41 Z" fill="#FACC15" />
            {/* Iconic Liver Bird Silhouette */}
            <path
              d="M32 18 C34 18 36 20 35 23 L42 29 C38 30 35 29 34 32 L36 44 L32 41 L28 44 L30 32 C29 29 26 30 22 29 L29 23 C28 20 30 18 32 18 Z"
              fill="#FFFFFF"
            />
            <path d="M35 21 L39 20" stroke="#F6EB61" strokeWidth="1.8" strokeLinecap="round" />
            <path d="M24 49 H40" stroke="#F6EB61" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
        );

      case 'g_chelsea':
        return (
          <svg viewBox="0 0 64 64" className="w-full h-full">
            <circle cx="32" cy="32" r="30" fill="#034694" stroke="#DBA111" strokeWidth="3.5" />
            <circle cx="32" cy="32" r="25" fill="none" stroke="#FFFFFF" strokeWidth="2.2" />
            <circle cx="32" cy="32" r="19" fill="#034694" stroke="#DBA111" strokeWidth="1.4" />
            {/* Top & Bottom Roses / Footballs */}
            <circle cx="32" cy="10.5" r="2.3" fill="#EF4444" />
            <circle cx="32" cy="53.5" r="2.3" fill="#EF4444" />
            <circle cx="10.5" cy="32" r="2.3" fill="#FFFFFF" />
            <circle cx="53.5" cy="32" r="2.3" fill="#FFFFFF" />
            {/* Rampant Lion + Staff */}
            <path d="M25 20 V45" stroke="#DBA111" strokeWidth="2.5" strokeLinecap="round" />
            <circle cx="25" cy="19" r="2.4" fill="#DBA111" />
            <path
              d="M30 23 C35 21 39 24 38 29 C41 31 41 36 37 38 L39 44 H33 L32 39 L28 44 H25 L29 34 C28 29 28 25 30 23 Z"
              fill="#FFFFFF"
            />
            <path d="M37 26 C42 23 43 29 40 33" fill="none" stroke="#DBA111" strokeWidth="2" strokeLinecap="round" />
          </svg>
        );

      case 'g_manutd':
        return (
          <svg viewBox="0 0 64 64" className="w-full h-full">
            <circle cx="32" cy="32" r="30" fill="#DA291C" stroke="#FBE122" strokeWidth="3.5" />
            <circle cx="32" cy="32" r="24.5" fill="none" stroke="#111827" strokeWidth="1.8" />
            {/* Central Gold-Bordered Shield */}
            <path
              d="M20 15 H44 V35 C44 43 38 49 32 52 C26 49 20 43 20 35 Z"
              fill="#DA291C"
              stroke="#FBE122"
              strokeWidth="2.2"
            />
            {/* Top Ship Panel */}
            <path d="M21 16 H43 V26 H21 Z" fill="#FBE122" />
            <path d="M26 23 H38 L36 25.5 H28 Z" fill="#111827" />
            <path d="M32 17 V23 M28 22 L32 18 L36 22 Z" fill="#DA291C" />
            {/* Trident Devil Motif */}
            <path d="M32 29 V46" stroke="#FBE122" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M26 30 V35 Q32 38 38 35 V30" fill="none" stroke="#FBE122" strokeWidth="2" strokeLinecap="round" />
            <circle cx="32" cy="39" r="3.5" fill="#111827" stroke="#FBE122" strokeWidth="1.4" />
          </svg>
        );

      case 'g_realmadrid':
        return (
          <svg viewBox="0 0 64 64" className="w-full h-full">
            <circle cx="32" cy="32" r="30" fill="#FFFFFF" stroke="#FEBE10" strokeWidth="3.5" />
            {/* Gold Crown at Top */}
            <path
              d="M21 19 L24 11 L29 15 L32 9 L35 15 L40 11 L43 19 Z"
              fill="#FEBE10"
              stroke="#B45309"
              strokeWidth="1.2"
            />
            <circle cx="32" cy="15" r="1.6" fill="#DC2626" />
            {/* Inner Gold Crest Circle */}
            <circle cx="32" cy="36" r="16" fill="#FFFFFF" stroke="#FEBE10" strokeWidth="3" />
            {/* Classic Diagonal Royal Blue Sash */}
            <path d="M20 26 L42 48 L45 45 L23 23 Z" fill="#00529F" />
            <circle cx="32" cy="36" r="11.5" fill="none" stroke="#00529F" strokeWidth="1.6" opacity="0.85" />
            {/* Inner Gold Crown Gem Core */}
            <path d="M27 36 L32 29 L37 36 L32 43 Z" fill="#FEBE10" opacity="0.9" />
          </svg>
        );

      case 'g_barcelona':
        return (
          <svg viewBox="0 0 64 64" className="w-full h-full">
            <circle cx="32" cy="32" r="30" fill="#004D98" stroke="#EDBB00" strokeWidth="3.5" />
            {/* Blaugrana Vertical Halves Outer Ring */}
            <clipPath id="barca-clip">
              <circle cx="32" cy="32" r="28" />
            </clipPath>
            <g clipPath="url(#barca-clip)">
              <rect x="0" y="0" width="64" height="64" fill="#004D98" />
              <rect x="14" y="0" width="9" height="64" fill="#A50044" />
              <rect x="32" y="0" width="9" height="64" fill="#A50044" />
              <rect x="50" y="0" width="9" height="64" fill="#A50044" />
            </g>
            {/* Classic Crest Pot */}
            <path
              d="M17 16 H47 L45 34 C45 45 39 51 32 54 C25 51 19 45 19 34 Z"
              fill="#004D98"
              stroke="#EDBB00"
              strokeWidth="2.4"
            />
            {/* Top Left St. George Cross */}
            <rect x="19" y="18" width="13" height="13" fill="#FFFFFF" />
            <path d="M25.5 18 V31 M19 24.5 H32" stroke="#DC2626" strokeWidth="3" />
            {/* Top Right Catalan Stripes */}
            <rect x="32" y="18" width="13" height="13" fill="#FACC15" />
            <rect x="34.5" y="18" width="2.5" height="13" fill="#DC2626" />
            <rect x="39.5" y="18" width="2.5" height="13" fill="#DC2626" />
            {/* Gold Divider */}
            <rect x="19" y="31" width="26" height="4" fill="#EDBB00" />
            {/* Bottom Blaugrana & Classic Ball */}
            <rect x="23" y="35" width="4.5" height="14" fill="#A50044" />
            <rect x="32" y="35" width="4.5" height="14" fill="#A50044" />
            <circle cx="32" cy="42.5" r="5" fill="#EDBB00" stroke="#111827" strokeWidth="1.2" />
          </svg>
        );

      case 'g_kcca':
        return (
          <svg viewBox="0 0 64 64" className="w-full h-full">
            <circle cx="32" cy="32" r="30" fill="#FACC15" stroke="#1E3A8A" strokeWidth="3.5" />
            <circle cx="32" cy="32" r="25" fill="none" stroke="#FFFFFF" strokeWidth="1.8" />
            {/* Royal Blue Kasasiro Shield */}
            <path
              d="M19 16 H45 V33 C45 43 38 49 32 52 C26 49 19 43 19 33 Z"
              fill="#1E3A8A"
              stroke="#FFFFFF"
              strokeWidth="2"
            />
            {/* Yellow Chevron / Kampala Stripes */}
            <path d="M20 28 L32 36 L44 28 V33 L32 41 L20 33 Z" fill="#FACC15" />
            {/* Golden Sun & Football Crest */}
            <circle cx="32" cy="23" r="4.8" fill="#FACC15" />
            <path d="M25 23 L32 16 L39 23" fill="none" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
            <circle cx="32" cy="43" r="4.5" fill="#FFFFFF" stroke="#1E3A8A" strokeWidth="1.3" />
            <polygon points="32,40.5 34.3,42 33.4,44.6 30.6,44.6 29.7,42" fill="#1E3A8A" />
          </svg>
        );

      case 'g_vipers':
        return (
          <svg viewBox="0 0 64 64" className="w-full h-full">
            <circle cx="32" cy="32" r="30" fill="#047857" stroke="#DC2626" strokeWidth="3.5" />
            <circle cx="32" cy="32" r="25" fill="none" stroke="#FACC15" strokeWidth="2" />
            {/* Kitende Shield */}
            <path
              d="M32 11 L49 18 V33 C49 44 41 51 32 55 C23 51 15 44 15 33 V18 Z"
              fill="#065F46"
              stroke="#FACC15"
              strokeWidth="2"
            />
            {/* Red Strike Band */}
            <path d="M18 19 H46 V24 H18 Z" fill="#DC2626" />
            {/* Venom Striking Serpent / Viper Crest */}
            <path
              d="M25 41 C22 36 25 30 31 28 C34 27 36 24 33 21 C37 21 41 25 39 30 C37 33 32 34 31 37 C31 39 35 40 39 40 C35 44 28 45 25 41 Z"
              fill="#FFFFFF"
            />
            <path d="M35 23 L39 21 M36 25 L40 24" stroke="#DC2626" strokeWidth="1.6" strokeLinecap="round" />
            <circle cx="32" cy="47.5" r="3.8" fill="#FACC15" stroke="#064E3B" strokeWidth="1.2" />
          </svg>
        );

      case 'g_cranes':
        return (
          <svg viewBox="0 0 64 64" className="w-full h-full">
            <circle cx="32" cy="32" r="30" fill="#111827" stroke="#FACC15" strokeWidth="3.5" />
            <path d="M8 24 H56 V40 H8 Z" fill="#FACC15" opacity="0.25" />
            <circle cx="32" cy="32" r="22" fill="#FFFFFF" stroke="#DC2626" strokeWidth="2.5" />
            {/* Crested Crane Silhouette */}
            <path d="M29 14 L33 12 L36 15 L32 18 Z" fill="#FACC15" />
            <path
              d="M31 18 C34 18 35 21 33 24 L39 32 C42 35 41 40 36 41 L34 49 H30 L31 41 L24 38 C23 33 27 28 30 24 C29 21 29 18 31 18 Z"
              fill="#111827"
            />
            <path d="M27 31 L37 35" stroke="#DC2626" strokeWidth="2.5" strokeLinecap="round" />
          </svg>
        );

      case 'g_tottenham':
        return (
          <svg viewBox="0 0 64 64" className="w-full h-full">
            <circle cx="32" cy="32" r="30" fill="#132257" stroke="#E2E8F0" strokeWidth="3.5" />
            <circle cx="32" cy="32" r="24.5" fill="#FFFFFF" />
            {/* Cockerel Standing on Football */}
            <circle cx="32" cy="43" r="8" fill="#132257" stroke="#FFFFFF" strokeWidth="1.5" />
            <polygon points="32,38 35.5,41 34,45.5 30,45.5 28.5,41" fill="#FFFFFF" />
            <path
              d="M30 14 C33 13 36 16 35 20 L38 25 C39 29 36 33 32 35 L33 38 H29 L29 34 C25 32 23 28 25 24 L29 20 C27 17 28 15 30 14 Z"
              fill="#132257"
            />
          </svg>
        );

      case 'g_bayern':
        return (
          <svg viewBox="0 0 64 64" className="w-full h-full">
            <circle cx="32" cy="32" r="30" fill="#DC052D" stroke="#FFFFFF" strokeWidth="3.5" />
            <circle cx="32" cy="32" r="21" fill="#FFFFFF" stroke="#DC052D" strokeWidth="2.5" />
            <clipPath id="bayern-clip">
              <circle cx="32" cy="32" r="18.5" />
            </clipPath>
            <g clipPath="url(#bayern-clip)">
              <rect x="12" y="12" width="40" height="40" fill="#FFFFFF" />
              <polygon points="32,12 42,22 32,32 22,22" fill="#0066B2" />
              <polygon points="22,22 32,32 22,42 12,32" fill="#0066B2" />
              <polygon points="42,22 52,32 42,42 32,32" fill="#0066B2" />
              <polygon points="32,32 42,42 32,52 22,42" fill="#0066B2" />
            </g>
          </svg>
        );

      case 'g_express':
        return (
          <svg viewBox="0 0 64 64" className="w-full h-full">
            <circle cx="32" cy="32" r="30" fill="#B91C1C" stroke="#FFFFFF" strokeWidth="3.5" />
            <circle cx="32" cy="32" r="24" fill="none" stroke="#F59E0B" strokeWidth="1.8" />
            {/* Soaring Red Eagle Crest */}
            <path
              d="M16 26 L28 30 L32 18 L36 30 L48 26 L40 36 L32 34 L24 36 Z"
              fill="#FFFFFF"
            />
            <circle cx="32" cy="43" r="6" fill="#F59E0B" stroke="#FFFFFF" strokeWidth="1.5" />
          </svg>
        );

      case 'g_chicago_empire':
      case 'g_killer_road_empire':
      case 'g_32_gang_empire':
      case 'g_busamaga_turf_empire':
        return (
          <svg viewBox="0 0 64 64" className="w-full h-full">
            <circle
              cx="32"
              cy="32"
              r="30"
              fill={team.crestPrimary}
              stroke={team.crestSecondary}
              strokeWidth="3.5"
            />
            <circle cx="32" cy="32" r="24" fill="none" stroke={team.crestAccent} strokeWidth="1.3" opacity="0.8" />
            <path
              d="M17 42 L20 22 L28 30 L32 18 L36 30 L44 22 L47 42 Z"
              fill={team.crestSecondary}
              stroke={team.crestAccent}
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <rect x="17" y="44" width="30" height="4.5" rx="2" fill={team.crestAccent} />
          </svg>
        );

      default:
        return (
          <svg viewBox="0 0 64 64" className="w-full h-full">
            <circle
              cx="32"
              cy="32"
              r="30"
              fill={team.crestPrimary || '#008069'}
              stroke={team.crestSecondary || '#FFFFFF'}
              strokeWidth="3.5"
            />
            <path
              d="M32 13 L48 19 V33 C48 43 41 49 32 53 C23 49 16 43 16 33 V19 Z"
              fill="none"
              stroke={team.crestAccent || '#FFFFFF'}
              strokeWidth="2.2"
            />
            <circle cx="32" cy="33" r="9" fill="#FFFFFF" />
            <polygon points="32,27 37,31 35,37 29,37 27,31" fill={team.crestPrimary || '#008069'} />
          </svg>
        );
    }
  };

  return (
    <div
      className={`relative shrink-0 ${SIZE_MAP[size]} rounded-full shadow-sm ${className}`}
      aria-label={`${team.name} official logo`}
    >
      <div className="w-full h-full rounded-full overflow-hidden bg-white dark:bg-[#111B21]">
        {renderCrestArt()}
      </div>

      {showOnlineDot && (
        <span
          aria-label="Active group"
          className={`absolute bottom-0 right-0 rounded-full bg-[#25D366] border-white dark:border-[#111B21] ${DOT_SIZE_MAP[size]}`}
        />
      )}
    </div>
  );
};
