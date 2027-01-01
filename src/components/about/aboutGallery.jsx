import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FaSearchPlus, FaTimes } from 'react-icons/fa';
import useOverlayLock from '../utilities/overlayLock';
import PhotoLightbox from '../ui/photoLightbox';
import PhotoStage from './photoStage';
import { navigate, photographyHref } from '../../util/navigation';
import { clearSpotifyCache, getFreshSpotifyTracksCache, getSpotifyTracks, SPOTIFY_PROFILE } from '../../util/spotify';

export function resetSpotifyCacheForTests() {
  clearSpotifyCache();
}

const galleryMetadata = {
  photography: ['Behind the lens', 'Photography by Quang', 'Close photography gallery'],
  // Reserved for a future expanded hiking gallery.
  hiking: ['On the trail', 'Hiking', 'Close hiking gallery'],
  personal: ['Beyond the résumé', 'More about Quang', 'Close personal photo gallery'],
  gaming: ['In the game', 'Gaming', 'Close gaming gallery'],
  music: ['On repeat', 'What I’ve been listening to', 'Close music activity'],
  cars: ['Under the hood', 'Cars', 'Close cars gallery'],
  technology: ['Inside the hardware', 'Technology', 'Close technology gallery']
};

const focusableSelector = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])'
].join(',');
const galleryLabels = {
  personal: 'More photos of Quang',
  hiking: 'More hiking photos',
  gaming: 'More gaming screenshots',
  cars: 'More car photos',
  technology: 'More technology photos'
};
const moreLabels = { music: 'View listening', technology: 'View specs and photos' };

function trapTabKey(event, container) {
  if (event.key !== 'Tab') return;
  const controls = container?.querySelectorAll(focusableSelector);
  if (!controls?.length) return;
  const first = controls[0];
  const last = controls[controls.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

export function ImageTrigger({ children, className, label, onOpen }) {
  return (
    <button className={className} type="button" aria-label={label} aria-haspopup="dialog" onClick={(event) => onOpen(event.currentTarget)}>
      {children}
      <span className="photography-gallery-zoom-hint" aria-hidden="true"><FaSearchPlus /></span>
    </button>
  );
}

/** The short label a gallery's dialog opens with, reused as the interest card's kicker. */
export const galleryEyebrow = (gallery) => galleryMetadata[gallery]?.[0];

export function InterestCard({ icon: Icon, title, copy, photos, gallery, galleryItems, hasNonPhotoContent = false, onOpen, onOpenImage, accessory = null, className = '', kicker = null, extra = null }) {
  const visibleSources = new Set((photos ?? []).map(({ src }) => src));
  const hasAdditionalContent = hasNonPhotoContent || Boolean(
    gallery && galleryItems?.some(({ src }) => !visibleSources.has(src))
  );
  const featuredImage = photos?.[0];
  const titleId = useId();
  // Photos are display-cropped only; `position` keeps the subject in frame and the viewer shows the whole image.
  const media = photos && (
    <div className={`interest-card-media${photos.length > 1 ? ' interest-card-media-pair' : ''}`}>
      {photos.map(({ src, width, height, alt, position }) => <img src={src} width={width} height={height} alt={alt} key={src} loading="lazy" decoding="async" style={position ? { objectPosition: position } : undefined} />)}
    </div>
  );

  return (
    <article className={`interest-card${className ? ` ${className}` : ''}`} data-reveal>
      <div className="interest-card-top">
        {featuredImage
          ? <ImageTrigger className="interest-card-media-button" label={`Open featured ${title} image`} onOpen={(trigger) => onOpenImage(featuredImage, trigger)}>{media}</ImageTrigger>
          : media}
        {accessory}
      </div>
      <div className="interest-card-body">
        {kicker && <p className="interest-card-kicker">{kicker}</p>}
        <h3 id={titleId}><Icon aria-hidden="true" />{title}</h3>
        <p>{copy}</p>
        {(hasAdditionalContent || extra) && (
          <div className="interest-card-actions">
            {hasAdditionalContent && (
              <button className="interest-view-more" type="button" aria-haspopup="dialog" aria-describedby={titleId} onClick={(event) => onOpen(gallery, event.currentTarget)}>
                {moreLabels[gallery] ?? 'View more'}
              </button>
            )}
            {extra}
          </div>
        )}
      </div>
    </article>
  );
}

function PhotoGallery({ items, label, className = '', onOpen }) {
  return (
    <div className={`photography-gallery${className ? ` ${className}` : ''}`} id={label === 'More photographs by Quang' ? 'photography-modal-gallery' : undefined} aria-label={label}>
      {items.map(({ src, width, height, alt, caption, shape }) => {
        const portrait = shape === 'portrait';
        return (
          <figure className={portrait ? 'photography-gallery-portrait' : undefined} key={src}>
            <ImageTrigger className="photography-gallery-image-button" onOpen={(trigger) => onOpen(src, alt, caption, trigger)} label={`Open image: ${caption}`}>
              <img src={src} width={width} height={height} alt={alt} loading="lazy" />
            </ImageTrigger>
            <figcaption>{caption}</figcaption>
          </figure>
        );
      })}
    </div>
  );
}

function SpecSheet({ groups }) {
  return (
    <div className="setup-specs">
      {groups.map(({ title, items }) => (
        <section key={title}>
          <h4>{title}</h4>
          <dl>
            {items.map(([label, name, detail]) => (
              <div key={label}><dt>{label}</dt><dd>{name}{detail && <> <span>{detail}</span></>}</dd></div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}

export function formatRelativePlayTime(playedAt, now = Date.now()) {
  const playedDate = new Date(playedAt);
  const nowDate = new Date(now);
  if (!playedAt || Number.isNaN(playedDate.getTime()) || Number.isNaN(nowDate.getTime())) return null;

  const elapsedSeconds = Math.max(0, Math.floor((nowDate.getTime() - playedDate.getTime()) / 1000));
  if (elapsedSeconds < 60) return 'Just now';
  const minutes = Math.floor(elapsedSeconds / 60);
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  if (hours < 48) return 'Yesterday';
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} days ago`;
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    ...(playedDate.getFullYear() !== nowDate.getFullYear() ? { year: 'numeric' } : {})
  }).format(playedDate);
}

function TrackPlayTime({ playedAt }) {
  const relativeTime = formatRelativePlayTime(playedAt);
  if (!relativeTime) return null;
  const playedDate = new Date(playedAt);
  const exactTime = playedDate.toLocaleString();
  return <time className="spotify-track-time" dateTime={playedDate.toISOString()} title={exactTime} aria-label={`Played ${exactTime}`}>{relativeTime}</time>;
}

function getPlayedAtTime(playedAt) {
  if (!playedAt) return null;
  const time = new Date(playedAt).getTime();
  return Number.isNaN(time) ? null : time;
}

export function SpotifyListening() {
  const cachedTracks = getFreshSpotifyTracksCache();
  const [tracks, setTracks] = useState(cachedTracks ?? []);
  const [status, setStatus] = useState(cachedTracks ? 'success' : 'loading');
  const [requestAttempt, setRequestAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    getSpotifyTracks()
      .then((recentTracks) => {
        if (!active) return;
        setTracks(recentTracks);
        setStatus('success');
      })
      .catch(() => { if (active) setStatus('error'); });
    return () => { active = false; };
  }, [requestAttempt]);

  const retry = () => {
    clearSpotifyCache();

    setStatus('loading');
    setRequestAttempt((attempt) => attempt + 1);
  };

  if (status === 'loading') return <div className="spotify-listening"><p>Loading recent listening...</p></div>;
  if (status === 'error') {
    return (
      <div className="spotify-listening">
        <div className="spotify-listening-status" role="status">
          <div className="spotify-listening-status-copy">
            <strong>Couldn’t load recent listening</strong>
            <p>Spotify activity is temporarily unavailable.</p>
          </div>

          <div className="spotify-listening-actions">
            <button
              className="spotify-retry-button"
              type="button"
              onClick={retry}
            >
              Retry
            </button>

            <a
              className="spotify-profile-link spotify-profile-link-error"
              href={SPOTIFY_PROFILE}
              target="_blank"
              rel="noreferrer"
              aria-label="View my Spotify"
            >
              View my Spotify ↗
            </a>
          </div>
        </div>
      </div>
    );
  }
  if (!tracks.length) return <div className="spotify-listening"><p>No recent listening activity to show.</p></div>;

  const sortedTracks = [...tracks].sort((first, second) => {
    const firstPlayedAt = getPlayedAtTime(first.playedAt);
    const secondPlayedAt = getPlayedAtTime(second.playedAt);
    const firstIsValid = firstPlayedAt !== null;
    const secondIsValid = secondPlayedAt !== null;
    if (firstIsValid && secondIsValid) return secondPlayedAt - firstPlayedAt;
    if (firstIsValid) return -1;
    if (secondIsValid) return 1;
    return 0;
  });

  return <div className="spotify-listening"><div className="spotify-track-list">{sortedTracks.map((track, index) => <a className={`spotify-track${index === 0 && getPlayedAtTime(track.playedAt) !== null ? ' spotify-track-latest' : ''}`} href={track.url} target="_blank" rel="noreferrer" key={`${track.id}-${track.playedAt}`}>{track.image && <img src={track.image} alt="" loading="lazy" />}<div><strong>{track.name}</strong><span>{track.artist}</span><small>{track.album}</small><TrackPlayTime playedAt={track.playedAt} /></div></a>)}</div><a className="interest-view-more spotify-profile-link" href={SPOTIFY_PROFILE} target="_blank" rel="noreferrer">View my Spotify</a></div>;
}

export function InterestGalleryModal({ activeGallery, galleries, specs = null, onClose }) {
  const [lightboxImage, setLightboxImage] = useState(null);
  const [stageIndex, setStageIndex] = useState(0);
  const lightboxTrigger = useRef(null);
  const lightboxOpen = useRef(false);
  const closeButton = useRef(null);
  const [eyebrow, title, closeLabel] = galleryMetadata[activeGallery];
  const stageItems = activeGallery === 'personal' ? galleries.personal : null;
  const stageCount = stageItems?.length ?? 0;
  useOverlayLock();

  const stepStage = useCallback((amount) => {
    setStageIndex((current) => (current + amount + stageCount) % stageCount);
  }, [stageCount]);

  const closeLightbox = useCallback(() => {
    lightboxOpen.current = false;
    setLightboxImage(null);
    requestAnimationFrame(() => lightboxTrigger.current?.focus());
  }, []);

  useEffect(() => {
    closeButton.current?.focus();
    const handleKeyDown = (event) => {
      if (lightboxOpen.current) return;
      if (event.key === 'Escape') { event.preventDefault(); onClose(); }
      else if (stageCount && event.key === 'ArrowLeft') { event.preventDefault(); stepStage(-1); }
      else if (stageCount && event.key === 'ArrowRight') { event.preventDefault(); stepStage(1); }
      else trapTabKey(event, closeButton.current?.closest('.photography-modal'));
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose, stageCount, stepStage]);

  const openLightbox = (src, alt, caption, trigger) => { lightboxTrigger.current = trigger; lightboxOpen.current = true; setLightboxImage({ src, alt, caption }); };
  // The stage and its viewer show the same photo, so browsing in one carries over to the other.
  const stagePhoto = stageItems?.[stageIndex];
  const viewerImage = lightboxImage && stagePhoto
    ? { ...stagePhoto, gallery: stageItems, galleryIndex: stageIndex }
    : lightboxImage;
  let content;
  if (activeGallery === 'music') content = <SpotifyListening />;
  else if (activeGallery === 'photography') content = <><PhotoGallery items={galleries.photography.slice(0, 4)} label="More photographs by Quang" className="photography-featured-gallery" onOpen={openLightbox} /><a className="button photography-view-all" href={photographyHref()} onClick={(event) => { event.preventDefault(); onClose(); const nextState = { ...(window.history.state ?? {}), restorePhotographyModal: true, returnSection: 'beyond-software' }; window.history.replaceState(nextState, '', window.location.pathname + window.location.hash); navigate(event.currentTarget.href); }}>View all</a></>;
  else if (stageItems) content = <PhotoStage items={stageItems} index={stageIndex} label={galleryLabels.personal} onSelect={setStageIndex} onStep={stepStage} onOpen={(trigger) => openLightbox(stagePhoto.src, stagePhoto.alt, stagePhoto.caption, trigger)} />;
  else content = <PhotoGallery items={galleries[activeGallery]} label={galleryLabels[activeGallery]} className={`${activeGallery}-gallery`} onOpen={openLightbox} />;

  return createPortal(
    <div
      className="photography-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <section
        className={`photography-modal${stageItems ? ' photography-modal--stage' : ''}`}
        role="dialog"
        aria-modal={lightboxImage ? undefined : "true"}
        aria-hidden={lightboxImage ? "true" : undefined}
        inert={Boolean(lightboxImage)}
        aria-labelledby="interest-modal-title"
      >
        <div className="photography-modal-header">
          <div>
            <p className="eyebrow">{eyebrow}</p>
            <h3 id="interest-modal-title">{title}</h3>
          </div>

          <button
            className="photography-modal-close"
            type="button"
            onClick={onClose}
            ref={closeButton}
            aria-label={closeLabel}
          >
            <FaTimes aria-hidden="true" />
          </button>
        </div>

        {specs && <SpecSheet groups={specs} />}
        {content}
      </section>

      {lightboxImage && (
        <PhotoLightbox
          image={viewerImage}
          onClose={closeLightbox}
          onPrevious={stageItems ? () => stepStage(-1) : undefined}
          onNext={stageItems ? () => stepStage(1) : undefined}
        />
      )}
    </div>,
    document.body
  );
}
