import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Film, Loader2, Play, X } from 'lucide-react';
import { ZenzeVideoPlayer } from './ZenzeVideoPlayer';
import { useStore } from '../context/StoreContext';
import { apiRequest } from '../lib/api';
import { VIDEO_CATEGORIES, type ZenzeVideoItem } from '../shared/videos';

interface ZenzeVideosSectionProps {
  /** Compact storefront preview strip mode (limits count and adds View All link). */
  compact?: boolean;
  /** Hide section completely on storefront when zero published videos exist. */
  hideWhenEmpty?: boolean;
}

export function ZenzeVideosSection({
  compact = false,
  hideWhenEmpty = false,
}: ZenzeVideosSectionProps) {
  const { navigate } = useStore();
  const [videos, setVideos] = useState<ZenzeVideoItem[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeVideo, setActiveVideo] = useState<ZenzeVideoItem | null>(null);

  const loadVideos = useCallback(async (category: string) => {
    setLoading(true);
    setError(null);
    try {
      const query = category && category !== 'All' ? `?category=${encodeURIComponent(category)}` : '';
      const res = await apiRequest<{ videos: ZenzeVideoItem[] }>(`/api/videos${query}`);
      setVideos(res.videos || []);
    } catch {
      setError('Unable to load videos right now.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadVideos(selectedCategory).catch(() => {});
  }, [selectedCategory, loadVideos]);

  if (hideWhenEmpty && !loading && !error && videos.length === 0 && selectedCategory === 'All') {
    return null;
  }

  const displayedVideos = compact ? videos.slice(0, 3) : videos;

  return (
    <section className={`${compact ? 'pt-8 sm:pt-12' : 'py-8 sm:py-12'} px-3 sm:px-6 lg:px-8`}>
      <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto space-y-6">
        {/* Section Heading */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E8E4DC] dark:border-[#27272C] pb-4">
          <div className="space-y-1">
            <p className="text-[10px] font-mono-tabular uppercase tracking-[0.28em] text-[#8C1D2F] dark:text-[#E06D7E] font-semibold">
              ZENZE Film Studio
            </p>
            <h2 className="font-display text-2xl sm:text-3xl lg:text-4xl font-semibold tracking-tight text-[#141413] dark:text-[#F5F3EE]">
              ZENZE Videos
            </h2>
            <p className="text-xs sm:text-sm text-[#6B6862] dark:text-[#A39F97] max-w-xl">
              Explore lookbooks, stitching showcases, new arrivals, and collection films curated by ZENZE.
            </p>
          </div>

          {compact && (
            <button
              type="button"
              onClick={() => navigate('/videos')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-[#8C1D2F] dark:text-[#E06D7E] hover:underline underline-offset-4 cursor-pointer"
            >
              <span>View All Videos</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Category Filter Tabs */}
        {!compact && (
          <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
            {['All', ...VIDEO_CATEGORIES].map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#8C1D2F] border-[#8C1D2F] text-white'
                      : 'bg-white dark:bg-[#16161A] border-[#E8E4DC] dark:border-[#27272C] text-[#141413] dark:text-[#F5F3EE] hover:border-[#8C1D2F]/50'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        )}

        {/* States */}
        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs text-[#6B6862] dark:text-[#A39F97]">
            <Loader2 className="w-4 h-4 animate-spin text-[#8C1D2F]" />
            <span>Loading ZENZE Videos...</span>
          </div>
        ) : error ? (
          <div className="p-8 rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] text-center space-y-2 text-xs">
            <p className="text-[#991B1B] dark:text-[#FCA5A5] font-medium">{error}</p>
            <button
              type="button"
              onClick={() => loadVideos(selectedCategory)}
              className="px-4 py-2 rounded-lg bg-[#8C1D2F] text-white font-semibold cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : displayedVideos.length === 0 ? (
          <div className="p-10 sm:p-14 rounded-2xl border border-dashed border-[#D8D1C5] dark:border-[#303038] bg-white dark:bg-[#16161A] text-center space-y-2">
            <Film className="w-9 h-9 mx-auto text-[#8C1D2F]/60" />
            <h3 className="font-display text-xl font-semibold text-[#141413] dark:text-[#F5F3EE]">
              {selectedCategory === 'All'
                ? 'ZENZE Videos Coming Soon'
                : `No Videos in ${selectedCategory} Yet`}
            </h3>
            <p className="text-xs sm:text-sm text-[#6B6862] dark:text-[#A39F97] max-w-md mx-auto">
              {selectedCategory === 'All'
                ? 'New brand films, outfit showcases, and stitching reels will appear here once published.'
                : 'Check back soon or explore another category.'}
            </p>
            {selectedCategory !== 'All' && (
              <button
                type="button"
                onClick={() => setSelectedCategory('All')}
                className="mt-2 px-4 py-2 rounded-lg bg-[#8C1D2F] text-white text-xs font-semibold cursor-pointer"
              >
                View All Categories
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6">
            {displayedVideos.map((video) => (
              <article
                key={video.id}
                className="group rounded-xl border border-[#E8E4DC] dark:border-[#27272C] bg-white dark:bg-[#16161A] overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg"
              >
                <button
                  type="button"
                  onClick={() => setActiveVideo(video)}
                  aria-label={`Watch ${video.title}`}
                  className="relative aspect-video bg-[#111113] overflow-hidden cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8C1D2F]"
                >
                  {video.thumbnailUrl ? (
                    <img
                      src={video.thumbnailUrl}
                      alt={video.title}
                      loading="lazy"
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-[#1C1917] via-[#141416] to-[#2B1218] flex items-center justify-center">
                      <Film className="w-10 h-10 text-[#D4B475]/55" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/20 to-transparent group-hover:via-black/30 transition-colors flex items-center justify-center">
                    <span className="w-14 h-14 rounded-full bg-[#8C1D2F]/95 border border-[#D4B475]/50 text-white flex items-center justify-center shadow-xl group-hover:scale-105 transition-transform">
                      <Play className="w-6 h-6 fill-current ml-0.5" />
                    </span>
                  </div>
                </button>

                <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-2">
                  <div className="space-y-1.5">
                    <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#8C1D2F] dark:text-[#E06D7E]">
                      {video.category}
                    </span>
                    <h3 className="font-display text-lg font-semibold text-[#141413] dark:text-[#F5F3EE] leading-snug line-clamp-2">
                      {video.title}
                    </h3>
                    {video.description && (
                      <p className="text-xs text-[#6B6862] dark:text-[#A39F97] leading-relaxed line-clamp-2">
                        {video.description}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveVideo(video)}
                    className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#141413] dark:text-[#F5F3EE] hover:text-[#8C1D2F] dark:hover:text-[#E06D7E] cursor-pointer self-start"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Watch Video</span>
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {/* Custom Video Player Modal (lazy-loads video only when opened) */}
      {activeVideo && activeVideo.videoUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={activeVideo.title}
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveVideo(null);
          }}
        >
          <div className="w-full max-w-4xl rounded-2xl bg-[#0F0F12] border border-[#D4B475]/25 overflow-hidden text-white shadow-2xl">
            <div className="flex items-start justify-between gap-4 px-4 sm:px-6 py-3.5 border-b border-white/10">
              <div className="min-w-0 space-y-0.5">
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#D4B475]">
                  {activeVideo.category}
                </p>
                <h3 className="font-display text-lg sm:text-xl font-semibold truncate">
                  {activeVideo.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveVideo(null)}
                aria-label="Close video player"
                className="p-2 rounded-lg hover:bg-white/10 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 sm:p-5 space-y-3">
              <ZenzeVideoPlayer
                src={activeVideo.videoUrl}
                poster={activeVideo.thumbnailUrl}
                title={activeVideo.title}
              />
              {activeVideo.description && (
                <p className="text-xs sm:text-sm text-[#CFCAC2] leading-relaxed">
                  {activeVideo.description}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
