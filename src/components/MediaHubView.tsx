import React, { useState } from 'react';
import {
  Award,
  Compass,
  DollarSign,
  ExternalLink,
  Film,
  Globe,
  Heart,
  MessageSquare,
  Music,
   Play,
  Search,
  Share2,
  Sparkles,
  Tv,
  Video,
  Zap,
} from 'lucide-react';

import type { Conversation, DiscoverableGroup, Message } from '../types/mirex';
import {
  findTeamGroupByTitle,
  PINNED_OFFICIAL_TEAM_IDS,
  TEAM_CHAT_GROUPS,
} from '../data/footballData';
import { Avatar } from './Avatar';
import { TeamLogoAvatar } from './TeamLogoAvatar';

interface MediaHubViewProps {
  onOpenProfile: () => void;
  onOpenMirexAI: (prompt?: string) => void;
  officialGroups?: DiscoverableGroup[];
  conversations?: Conversation[];
  messagesByConv?: Record<string, Message[]>;
  onJoinDiscoverableGroup?: (group: DiscoverableGroup) => Promise<void>;
}

interface MediaItem {
  id: string;
  platform: 'youtube' | 'tiktok' | 'instagram' | 'facebook' | 'whatsapp' | 'spotify' | 'netflix' | 'twitch' | 'x';
  title: string;
  author: string;
  thumbnail: string;
  url: string;
  views: string;
  likes: string;
  category: string;
  isAd?: boolean;
  sponsorName?: string;
  rewardAmount?: number;
}

const SAMPLE_MEDIA_ITEMS: MediaItem[] = [
  {
    id: 'ad_1',
    platform: 'facebook',
    title: 'Earn $50 Daily with Mirex Creator Partnership Program',
    author: 'Mirex Ads Network',
    thumbnail: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=600&q=80',
    url: 'https://whatsapp.com',
    views: 'Sponsored Ad',
    likes: 'Promoted',
    category: 'Monetization',
    isAd: true,
    sponsorName: 'Mirex Ads',
    rewardAmount: 0.15,
  },
  {
    id: 'yt_1',
    platform: 'youtube',
    title: 'Top 10 Tech Breakthroughs & AI Innovations of 2026',
    author: 'Tech Insider',
    thumbnail: 'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=600&q=80',
    url: 'https://www.youtube.com',
    views: '1.2M views',
    likes: '95K',
    category: 'Technology',
  },
  {
    id: 'sp_1',
    platform: 'spotify',
    title: 'Top Global Hits 2026 - Official Podcast & Live Music',
    author: 'Spotify Charts',
    thumbnail: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=600&q=80',
    url: 'https://open.spotify.com',
    views: '2.5M streams',
    likes: '180K',
    category: 'Music',
  },
  {
    id: 'wa_1',
    platform: 'whatsapp',
    title: 'WhatsApp Channels: How creators reach millions instantly',
    author: 'WhatsApp Creators',
    thumbnail: 'https://images.unsplash.com/photo-1611746872915-64382b5c76da?auto=format&fit=crop&w=600&q=80',
    url: 'https://whatsapp.com',
    views: '850K views',
    likes: '74K',
    category: 'Messaging',
  },
  {
    id: 'tt_1',
    platform: 'tiktok',
    title: 'Mind-blowing coding tricks in 60 seconds #shorts',
    author: 'CodeMaster_X',
    thumbnail: 'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?auto=format&fit=crop&w=600&q=80',
    url: 'https://www.tiktok.com',
    views: '3.4M views',
    likes: '420K',
    category: 'Education',
  },
  {
    id: 'nf_1',
    platform: 'netflix',
    title: 'Cyber Heist: Season 4 Official Trailer & Exclusive Premiere',
    author: 'Netflix Entertainment',
    thumbnail: 'https://images.unsplash.com/photo-1574375927938-d5a98e8ffe85?auto=format&fit=crop&w=600&q=80',
    url: 'https://www.netflix.com',
    views: '4.8M views',
    likes: '510K',
    category: 'Entertainment',
  },
  {
    id: 'ad_2',
    platform: 'instagram',
    title: 'Supercharge Your Productivity with Next-Gen Cloud Apps',
    author: 'CloudScale Partners',
    thumbnail: 'https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=600&q=80',
    url: 'https://instagram.com',
    views: 'Sponsored Ad',
    likes: 'Promoted',
    category: 'Monetization',
    isAd: true,
    sponsorName: 'CloudScale Inc',
    rewardAmount: 0.10,
  },
  {
    id: 'ig_1',
    platform: 'instagram',
    title: 'Sunset vibes in Santorini 🌅✨ #travel #explore',
    author: 'wanderlust_diaries',
    thumbnail: 'https://images.unsplash.com/photo-1570077188670-e3a8d69ac5ff?auto=format&fit=crop&w=600&q=80',
    url: 'https://www.instagram.com',
    views: '890K',
    likes: '112K',
    category: 'Travel',
  },
  {
    id: 'tw_1',
    platform: 'twitch',
    title: 'Live 24/7 Esports Championship Finals - Global Stream',
    author: 'Twitch Esports Arena',
    thumbnail: 'https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=600&q=80',
    url: 'https://www.twitch.tv',
    views: '1.9M live viewers',
    likes: '290K',
    category: 'Gaming',
  },
  {
    id: 'fb_1',
    platform: 'facebook',
    title: 'Live cooking masterclass: Gourmet pasta from scratch',
    author: 'Chef Marco Live',
    thumbnail: 'https://images.unsplash.com/photo-1556910103-1c02745aae4d?auto=format&fit=crop&w=600&q=80',
    url: 'https://www.facebook.com',
    views: '540K views',
    likes: '68K',
    category: 'Food & Lifestyle',
  },
];

export const MediaHubView: React.FC<MediaHubViewProps> = ({
  onOpenProfile,
  onOpenMirexAI,
  officialGroups = [],
  messagesByConv = {},
  onJoinDiscoverableGroup,
}) => {
  const pinnedTeams = PINNED_OFFICIAL_TEAM_IDS.map((tid) => {
    const team = TEAM_CHAT_GROUPS.find((t) => t.id === tid)!;
    const disc =
      officialGroups.find((g) => g.teamId === tid) ||
      ({
        id: `official_${team.id}`,
        conversationId: `official_${team.id}`,
        title: team.name,
        description: team.description,
        photoUrl: '',
        category: 'official',
        groupKind: team.kind === 'empire' ? 'empire' : 'football',
        teamId: team.id,
        creatorId: 'mirex_official',
        creatorName: 'Mirex Founder',
        memberIds: [],
        createdAt: 0,
        updatedAt: 0,
      } satisfies DiscoverableGroup);
    const groupMsgs = messagesByConv[disc.conversationId] || [];
    const videos = groupMsgs.filter(
      (m) =>
        !m.deletedForEveryone &&
        (m.text.startsWith('__VIDEO__:') ||
          (m.mediaUrl && m.mediaUrl.startsWith('data:video/')))
    );
    return { team, disc, videos };
  });
  const [activePlatform, setActivePlatform] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [earningsBalance, setEarningsBalance] = useState<number>(12.50);
  const [adWatchModal, setAdWatchModal] = useState<{
    title: string;
    sponsor: string;
    reward: number;
  } | null>(null);
  const [watchingCountdown, setWatchingCountdown] = useState<number>(0);

  const platforms = [
    { id: 'all', label: 'All Media & Ads', icon: Globe },
    { id: 'ads', label: 'Monetization Ads', icon: DollarSign },
    { id: 'whatsapp', label: 'WhatsApp', icon: MessageSquare },
    { id: 'youtube', label: 'YouTube', icon: Tv },
    { id: 'tiktok', label: 'TikTok', icon: Film },
    { id: 'instagram', label: 'Instagram', icon: CameraIcon },
    { id: 'facebook', label: 'Facebook', icon: Video },
    { id: 'netflix', label: 'Netflix', icon: Tv },
    { id: 'spotify', label: 'Spotify', icon: Music },
    { id: 'twitch', label: 'Twitch', icon: Play },
  ];

  const filteredItems = SAMPLE_MEDIA_ITEMS.filter((item) => {
    if (activePlatform === 'ads') return item.isAd;
    const matchesPlatform = activePlatform === 'all' || item.platform === activePlatform;
    const matchesSearch =
      item.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.author.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.category.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesPlatform && matchesSearch;
  });

  const handleWatchAd = (title: string, sponsor: string, reward: number) => {
    setAdWatchModal({ title, sponsor, reward });
    setWatchingCountdown(5);

    const timer = setInterval(() => {
      setWatchingCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          setEarningsBalance((b) => Number((b + reward).toFixed(2)));
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  return (
    <div className="flex flex-col h-full bg-[#F0F2F5] dark:bg-[#0b141a] text-[#111B21] dark:text-[#E9EDEF]">
      {/* Top Header */}
      <div className="px-4 py-3 bg-[#00a884] dark:bg-[#202c33] text-white flex items-center justify-between shadow-md shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
            <Globe className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-bold leading-tight">Mirex Media Hub & Ad Earn</h1>
            <p className="text-xs text-white/80">Social Media, Entertainment & Earn Money</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 text-xs font-bold">
            <DollarSign className="w-4 h-4 text-yellow-300" />
            <span>${earningsBalance.toFixed(2)} USD</span>
          </div>
          <button
            type="button"
            onClick={() => onOpenMirexAI('How can I maximize my earnings watching ads on Mirex?')}
            className="p-2 rounded-full hover:bg-white/10 transition-colors"
            title="Ask AI about Earning"
          >
            <Sparkles className="w-5 h-5 text-white" />
          </button>
          <button
            type="button"
            onClick={onOpenProfile}
            className="p-2 rounded-full hover:bg-white/10 transition-colors lg:hidden"
          >
            <div className="w-7 h-7 rounded-full bg-white/30 flex items-center justify-center text-xs font-bold">
              ME
            </div>
          </button>
        </div>
      </div>

      {/* Earnings Dashboard Banner (Compact) */}
      <div className="mx-3 mt-2 px-3 py-2 rounded-xl bg-gradient-to-r from-[#00a884] to-[#25D366] text-white shadow-sm flex items-center justify-between shrink-0 text-xs">
        <div className="flex items-center gap-2">
          <Award className="w-4 h-4 text-yellow-200 shrink-0" />
          <span className="font-bold">Creator Reward: Watch ads & earn!</span>
        </div>
        <div className="flex items-center gap-1.5 font-extrabold text-yellow-200">
          <DollarSign className="w-3.5 h-3.5" />
          <span>${earningsBalance.toFixed(2)}</span>
        </div>
      </div>

      {/* Search & Quick Launch Bar */}
      <div className="p-3 bg-white dark:bg-[#111B21] border-b border-black/8 dark:border-white/10 space-y-3 shrink-0 mt-3">
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#54656F] dark:text-[#8696A0]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search entertainment apps, movies, music, reels, sponsor ads..."
            className="w-full pl-10 pr-4 py-2 rounded-lg bg-[#F0F2F5] dark:bg-[#202C33] text-sm text-[#111B21] dark:text-[#E9EDEF] placeholder-[#54656F] dark:placeholder-[#8696A0] focus:outline-none focus:ring-1 focus:ring-[#00a884]"
          />
        </div>

        {/* Platform Filter Buttons */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          {platforms.map((p) => {
            const Icon = p.icon;
            const active = activePlatform === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setActivePlatform(p.id)}
                className={`flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                  active
                    ? 'bg-[#00a884] text-white shadow-sm ring-2 ring-[#00a884]/40'
                    : 'bg-[#F0F2F5] dark:bg-[#202C33] text-[#54656F] dark:text-[#8696A0] hover:bg-black/5 dark:hover:bg-white/10'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {p.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Video Feed — Official 7 Groups FIRST */}
        <div className="bg-white dark:bg-[#202C33] rounded-2xl p-4 shadow-sm border border-[#00A884]/25 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#008069] dark:text-[#25D366] flex items-center gap-1.5">
                <Video className="w-4 h-4" />
                <span>Video Feed · Official Groups First</span>
              </h2>
              <p className="text-[11px] text-[#54656F] dark:text-[#8696A0]">
                Arsenal, Man United, Liverpool &amp; Empire Official Groups
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {pinnedTeams.map(({ team, disc, videos }) => {
              const latestVid = videos[videos.length - 1];
              const matchedTeam = findTeamGroupByTitle(team.name) || team;
              return (
                <div
                  key={disc.id}
                  className="p-3 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] border border-black/5 dark:border-white/5 flex flex-col justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {matchedTeam ? (
                      <TeamLogoAvatar team={matchedTeam} size="sm" />
                    ) : (
                      <Avatar name={disc.title} photoUrl={disc.photoUrl} isGroup size="sm" />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#111B21] dark:text-[#E9EDEF] truncate">
                        {disc.title}
                      </p>
                      <p className="text-[10.5px] text-[#54656F] dark:text-[#8696A0] truncate">
                        {videos.length > 0
                          ? `${videos.length} group video${videos.length > 1 ? 's' : ''}`
                          : `${disc.memberIds.length} members · Video Feed`}
                      </p>
                    </div>
                  </div>
                  {latestVid?.mediaUrl && (
                    <video
                      controls
                      src={latestVid.mediaUrl}
                      className="w-full max-h-28 rounded-lg bg-black"
                    />
                  )}
                  <div className="flex items-center gap-1.5">
                    {onJoinDiscoverableGroup && (
                      <button
                        type="button"
                        onClick={() => void onJoinDiscoverableGroup(disc)}
                        className="flex-1 py-1.5 rounded-lg bg-[#25D366] text-[#053322] text-[11px] font-bold hover:brightness-95 cursor-pointer"
                      >
                        {disc.memberIds.length > 0 ? 'Open Group' : 'Join & Watch'}
                      </button>
                    )}
                    <a
                      href={`https://www.youtube.com/results?search_query=${encodeURIComponent(`${disc.title} highlights`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#202C33] text-[11px] font-semibold text-[#111B21] dark:text-[#E9EDEF] hover:bg-red-600 hover:text-white transition-colors"
                    >
                      YouTube
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Direct App Launch Grid */}
        <div className="bg-white dark:bg-[#202C33] rounded-2xl p-4 shadow-sm border border-black/5 dark:border-white/5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#54656F] dark:text-[#8696A0] mb-3">
            Open in Social Media & Entertainment Apps
          </h2>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
            <a
              href="https://web.whatsapp.com"
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-col items-center p-3 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] hover:scale-[1.02] transition-transform text-center group"
            >
              <div className="w-12 h-12 rounded-2xl bg-[#25D366] text-white flex items-center justify-center shadow-md mb-2">
                <MessageSquare className="w-6 h-6" />
              </div>
              <span className="text-xs font-bold">WhatsApp</span>
            </a>

            <a
              href="https://www.youtube.com"
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-col items-center p-3 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] hover:scale-[1.02] transition-transform text-center group"
            >
              <div className="w-12 h-12 rounded-2xl bg-red-600 text-white flex items-center justify-center shadow-md mb-2">
                <Tv className="w-6 h-6" />
              </div>
              <span className="text-xs font-bold">YouTube</span>
            </a>

            <a
              href="https://www.tiktok.com"
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-col items-center p-3 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] hover:scale-[1.02] transition-transform text-center group"
            >
              <div className="w-12 h-12 rounded-2xl bg-black text-white dark:bg-white dark:text-black flex items-center justify-center shadow-md mb-2">
                <Film className="w-6 h-6" />
              </div>
              <span className="text-xs font-bold">TikTok</span>
            </a>

            <a
              href="https://www.instagram.com"
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-col items-center p-3 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] hover:scale-[1.02] transition-transform text-center group"
            >
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-yellow-500 via-pink-500 to-purple-600 text-white flex items-center justify-center shadow-md mb-2">
                <Compass className="w-6 h-6" />
              </div>
              <span className="text-xs font-bold">Instagram</span>
            </a>

            <a
              href="https://www.netflix.com"
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-col items-center p-3 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] hover:scale-[1.02] transition-transform text-center group"
            >
              <div className="w-12 h-12 rounded-2xl bg-red-700 text-white flex items-center justify-center shadow-md mb-2">
                <Tv className="w-6 h-6" />
              </div>
              <span className="text-xs font-bold">Netflix</span>
            </a>

            <a
              href="https://open.spotify.com"
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-col items-center p-3 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] hover:scale-[1.02] transition-transform text-center group"
            >
              <div className="w-12 h-12 rounded-2xl bg-[#1DB954] text-white flex items-center justify-center shadow-md mb-2">
                <Music className="w-6 h-6" />
              </div>
              <span className="text-xs font-bold">Spotify</span>
            </a>
          </div>
        </div>

        {/* Media & Ads Feed Grid */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#54656F] dark:text-[#8696A0]">
              Trending Entertainment & Earning Ads ({filteredItems.length})
            </h2>
            <button
              type="button"
              onClick={() => onOpenMirexAI('How do I boost my ad earnings on Mirex?')}
              className="text-xs text-[#00a884] font-semibold hover:underline flex items-center gap-1"
            >
              <Sparkles className="w-3.5 h-3.5" /> AI Earning Guide
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredItems.map((item) => (
              <div
                key={item.id}
                className={`bg-white dark:bg-[#202C33] rounded-2xl overflow-hidden shadow-sm border flex flex-col group hover:shadow-md transition-shadow ${
                  item.isAd
                    ? 'border-yellow-500/60 bg-gradient-to-b from-yellow-500/5 to-transparent dark:from-yellow-500/10'
                    : 'border-black/5 dark:border-white/5'
                }`}
              >
                {/* Thumbnail Preview */}
                <div className="relative aspect-video bg-black/10 overflow-hidden">
                  <img
                    src={item.thumbnail}
                    alt={item.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent flex items-end p-3 justify-between">
                    <span className="px-2 py-0.5 rounded-md bg-black/60 text-white text-[10px] font-semibold uppercase tracking-wider">
                      {item.platform}
                    </span>
                    {item.isAd && (
                      <span className="px-2.5 py-1 rounded-md bg-yellow-500 text-black text-[10px] font-extrabold uppercase tracking-wider flex items-center gap-1 shadow-md">
                        <DollarSign className="w-3.5 h-3.5" /> Earn +${item.rewardAmount?.toFixed(2)}
                      </span>
                    )}
                  </div>
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="absolute inset-0 flex items-center justify-center bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <div className="w-12 h-12 rounded-full bg-[#25D366] text-white flex items-center justify-center shadow-lg transform scale-90 group-hover:scale-100 transition-transform">
                      <Play className="w-5 h-5 fill-white" />
                    </div>
                  </a>
                </div>

                {/* Details */}
                <div className="p-3.5 flex-1 flex flex-col justify-between space-y-2">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-[#00a884] font-semibold">
                        {item.category}
                      </span>
                      {item.sponsorName && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-yellow-500/10 text-yellow-600 dark:text-yellow-400 font-bold">
                          Sponsored Ad by {item.sponsorName}
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-bold leading-snug line-clamp-2 mt-0.5">
                      {item.title}
                    </h3>
                    <p className="text-xs text-[#54656F] dark:text-[#8696A0] mt-1">
                      {item.author}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-black/5 dark:border-white/5 flex items-center justify-between text-xs text-[#54656F] dark:text-[#8696A0]">
                    <div className="flex items-center gap-3">
                      <span className="flex items-center gap-1">
                        <Play className="w-3.5 h-3.5" /> {item.views}
                      </span>
                      {!item.isAd && (
                        <span className="flex items-center gap-1">
                          <Heart className="w-3.5 h-3.5 text-red-500 fill-red-500" /> {item.likes}
                        </span>
                      )}
                    </div>
                    {item.isAd ? (
                      <button
                        type="button"
                        onClick={() => handleWatchAd(item.title, item.sponsorName || 'Sponsor', item.rewardAmount || 0.10)}
                        className="px-3.5 py-1.5 rounded-lg bg-yellow-500 hover:bg-yellow-600 text-black font-extrabold text-xs flex items-center gap-1 shadow-sm transition-colors cursor-pointer"
                      >
                        <Zap className="w-3.5 h-3.5 fill-black" /> Watch & Earn ${item.rewardAmount?.toFixed(2)}
                      </button>
                    ) : (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-lg bg-[#F0F2F5] dark:bg-[#111B21] hover:bg-[#25D366] hover:text-white font-semibold text-xs flex items-center gap-1 transition-colors"
                      >
                        Watch <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Ad Watch Modal Simulator */}
      {adWatchModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#202C33] rounded-2xl max-w-md w-full p-6 shadow-2xl text-center space-y-4 border border-black/10 dark:border-white/10">
            <div className="w-16 h-16 rounded-full bg-yellow-500/20 text-yellow-500 flex items-center justify-center mx-auto">
              <DollarSign className="w-8 h-8" />
            </div>
            <div>
              <h3 className="text-lg font-bold">Watching Sponsored Ad</h3>
              <p className="text-xs text-[#54656F] dark:text-[#8696A0] mt-1">
                {adWatchModal.title}
              </p>
              <span className="inline-block mt-2 px-2.5 py-1 rounded-full bg-yellow-500/10 text-yellow-600 dark:text-yellow-400 text-xs font-bold">
                Sponsored by {adWatchModal.sponsor}
              </span>
            </div>

            <div className="py-6 bg-[#F0F2F5] dark:bg-[#111B21] rounded-xl">
              {watchingCountdown > 0 ? (
                <div className="space-y-2">
                  <div className="text-3xl font-extrabold text-[#00a884] tabular-nums">
                    0:0{watchingCountdown}
                  </div>
                  <p className="text-xs text-[#54656F] dark:text-[#8696A0]">
                    Please watch ad to claim your +${adWatchModal.reward.toFixed(2)} reward...
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="text-2xl font-extrabold text-green-500 flex items-center justify-center gap-1">
                    🎉 +${adWatchModal.reward.toFixed(2)} Credited!
                  </div>
                  <p className="text-xs text-[#54656F] dark:text-[#8696A0]">
                    Reward successfully added to your Mirex wallet balance!
                  </p>
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={watchingCountdown > 0}
              onClick={() => setAdWatchModal(null)}
              className={`w-full py-3 rounded-xl font-bold text-sm transition-colors cursor-pointer ${
                watchingCountdown > 0
                  ? 'bg-gray-300 dark:bg-gray-700 text-gray-500 cursor-not-allowed'
                  : 'bg-[#25D366] text-white hover:bg-[#20ba5a]'
              }`}
            >
              {watchingCountdown > 0 ? 'Watching Ad...' : 'Claim Reward & Close'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

function CameraIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      {...props}
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
      <circle cx="12" cy="13" r="3" />
    </svg>
  );
}
