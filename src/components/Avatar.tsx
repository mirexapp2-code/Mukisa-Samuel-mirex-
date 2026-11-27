import { Users } from 'lucide-react';
import { useState } from 'react';
import { findTeamGroupByTitle } from '../data/footballData';
import { getAvatarTone, getInitials } from '../lib/mediaUtils';
import { TeamLogoAvatar } from './TeamLogoAvatar';

interface AvatarProps {
  name: string;
  photoUrl?: string;
  isGroup?: boolean;
  isOnline?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  ring?: 'unseen' | 'seen' | 'none';
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-8 h-8 text-xs',
  sm: 'w-10 h-10 text-sm',
  md: 'w-12 h-12 text-base',
  lg: 'w-14 h-14 text-lg',
  xl: 'w-20 h-20 text-2xl',
};

export function Avatar({
  name,
  photoUrl,
  isGroup = false,
  isOnline = false,
  size = 'md',
  ring = 'none',
}: AvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const showImage = Boolean(photoUrl && !imgFailed);
  const matchedTeam = isGroup && !showImage ? findTeamGroupByTitle(name) : undefined;

  if (matchedTeam) {
    return (
      <TeamLogoAvatar
        team={matchedTeam}
        size={size}
        showOnlineDot={isOnline || matchedTeam.onlineFans > 0}
      />
    );
  }

  const ringClass =
    ring === 'unseen'
      ? 'ring-2 ring-[#25D366] ring-offset-2 ring-offset-white dark:ring-offset-[#111B21]'
      : ring === 'seen'
        ? 'ring-2 ring-[#8696A0]/50 ring-offset-2 ring-offset-white dark:ring-offset-[#111B21]'
        : '';

  return (
    <div className={`relative shrink-0 ${SIZE_CLASSES[size]} rounded-full ${ringClass}`}>
      {showImage ? (
        <img
          src={photoUrl}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover rounded-full"
        />
      ) : (
        <div
          className={`w-full h-full rounded-full flex items-center justify-center font-display font-semibold select-none ${
            isGroup
              ? 'bg-[#25D366] dark:bg-[#00A884] text-white'
              : getAvatarTone(name || 'Mirex')
          }`}
        >
          {isGroup ? (
            <Users
              className={
                size === 'xl'
                  ? 'w-10 h-10'
                  : size === 'lg'
                    ? 'w-7 h-7'
                    : size === 'sm'
                      ? 'w-5 h-5'
                      : 'w-6 h-6'
              }
            />
          ) : (
            getInitials(name)
          )}
        </div>
      )}

      {isOnline && (
        <span
          aria-label="Online"
          className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-[#25D366] border-2 border-white dark:border-[#111B21]"
        />
      )}
    </div>
  );
}
