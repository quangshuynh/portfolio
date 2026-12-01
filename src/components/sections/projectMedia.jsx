import React, { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { FaExternalLinkAlt, FaPlay, FaRedo } from 'react-icons/fa';
import { HomeImageTrigger } from '../utilities/homeLightbox';

// Display-sized WebP derivatives written by `npm run prepare:images`: every
// project logo, video poster, and the screenshots of private repositories.
const optimizedImages = import.meta.glob('../../assets/optimized/*.webp', { eager: true, import: 'default' });
// Project videos encoded by `npm run prepare:videos`. The build serves them from
// this site under content-hashed URLs, as video/mp4 with byte ranges.
const bundledVideos = import.meta.glob('../../assets/video/*.mp4', { eager: true, query: '?url', import: 'default' });

/**
 * resolves a bundled derivative by file name
 * :param name: file name without extension, e.g. ordixa-logo
 * :returns: bundled asset URL, or undefined when no derivative exists
 */
export function optimizedImage(name) {
  return optimizedImages[`../../assets/optimized/${name}.webp`];
}

/**
 * resolves a project image entry to a URL
 * :param image: screenshot entry with either a pinned `src` or a `local` derivative name
 * :returns: image URL
 */
export function imageSource(image) {
  return image.src ?? optimizedImage(image.local);
}

/**
 * builds the lightbox gallery for a project's screenshots
 * :param project: project entry
 * :returns: gallery entries for the lightbox
 */
export function lightboxGallery(project) {
  return project.screenshots.map((shot) => ({ src: imageSource(shot), alt: shot.alt, caption: shot.caption }));
}

/**
 * renders one screenshot as a lightbox trigger
 * :param project: project entry
 * :param index: screenshot index
 * :param imageClassName: class for the <img>
 * :returns: screenshot markup
 */
export function ProjectScreenshot({ project, index, imageClassName }) {
  const shot = project.screenshots[index];
  const multiple = project.screenshots.length > 1;
  return (
    <HomeImageTrigger
      // A fresh trigger per image clears any failure state from the previous one.
      key={imageSource(shot)}
      src={imageSource(shot)}
      width={shot.width}
      height={shot.height}
      imageClassName={imageClassName}
      alt={shot.alt}
      caption={shot.caption}
      gallery={multiple ? lightboxGallery(project) : undefined}
      galleryIndex={multiple ? index : undefined}
    />
  );
}

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/**
 * formats a whole number of seconds as m:ss
 * :param seconds: duration in seconds
 * :returns: e.g. 0:23
 */
export const formatDuration = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/**
 * resolves a project video to the URL the site serves it from
 * :param video: project video entry
 * :returns: bundled MP4 URL, or undefined when src/assets/video has no such file
 */
export function videoSource(video) {
  return bundledVideos[`../../assets/video/${video.file}.mp4`];
}

/**
 * resolves a project video's poster: its same-origin derivative, else the pinned original
 * :param video: project video entry
 * :returns: image URL
 */
export function videoPoster(video) {
  return optimizedImage(`${video.file}-poster`) ?? video.poster;
}

// How long playing video may go without moving before the player offers a
// retry and the file itself. Progress is watched directly: engines do not all
// report a stall with a 'waiting' event.
export const SLOW_VIDEO_MS = 12_000;
const PROGRESS_CHECK_MS = 1_000;

// HTMLMediaElement error codes, in words a visitor can act on.
const MEDIA_ERRORS = {
  1: 'Loading the video was interrupted.',
  2: 'The video stopped loading because of a network problem.',
  3: 'This browser could not decode the video.',
  4: 'This browser could not load the video file.',
};

/**
 * renders a project video behind its poster: only the poster is fetched until
 * the visitor presses play, so the page never downloads video it does not
 * show. Sound only ever starts from that press; with reduced motion the player
 * loads paused instead. A load that fails says why and offers a retry and the
 * file itself; one that stalls on a slow connection offers the same without
 * stopping it.
 * :param project: project entry with a `video`
 * :returns: video figure markup
 */
export function ProjectVideo({ project }) {
  const { video } = project;
  const src = videoSource(video);
  const poster = videoPoster(video);
  const [stage, setStage] = useState('poster');
  // A new key per attempt gives a retry a fresh element and a fresh request.
  const [attempt, setAttempt] = useState(0);
  const [problem, setProblem] = useState('');
  const [notice, setNotice] = useState('');
  const player = useRef(null);
  const retry = useRef(null);
  const watchdog = useRef(0);
  const lastProgress = useRef({ time: 0, at: 0 });
  const label = `${video.title} (${formatDuration(video.duration)}, with sound)`;

  const clearSlow = () => setNotice((current) => (current === 'slow' ? '' : current));
  const stopWatching = () => {
    clearInterval(watchdog.current);
    watchdog.current = 0;
  };
  useEffect(() => stopWatching, []);

  // While the video is meant to be playing, notice when its clock stops.
  const watchProgress = () => {
    stopWatching();
    lastProgress.current = { time: player.current?.currentTime ?? 0, at: Date.now() };
    watchdog.current = setInterval(() => {
      const element = player.current;
      if (!element || element.paused || element.ended) return;
      if (element.currentTime !== lastProgress.current.time) {
        lastProgress.current = { time: element.currentTime, at: Date.now() };
        clearSlow();
      } else if (Date.now() - lastProgress.current.at >= SLOW_VIDEO_MS) {
        setNotice('slow');
      }
    }, PROGRESS_CHECK_MS);
  };
  const halted = () => {
    stopWatching();
    clearSlow();
  };

  const start = () => {
    // Mount the player inside the click so play() keeps the user gesture
    // (Safari drops it across an effect), and move focus off the vanished button.
    stopWatching();
    flushSync(() => {
      setStage('player');
      setAttempt((count) => count + 1);
      setProblem('');
      setNotice('');
    });
    const element = player.current;
    element?.focus({ preventScroll: true });
    if (!element || prefersReducedMotion()) return;
    element.play()?.catch((error) => {
      // NotAllowedError: the browser wants a press on its own play control.
      // AbortError (a retry or tab switch replaced the load) and
      // NotSupportedError (also reported by the error event) need nothing here.
      if (error?.name === 'NotAllowedError') setNotice('blocked');
    });
  };

  const fail = () => {
    const hadFocus = Boolean(player.current) && document.activeElement === player.current;
    stopWatching();
    flushSync(() => {
      setProblem(MEDIA_ERRORS[player.current?.error?.code] ?? 'The video could not be played.');
      setNotice('');
      setStage('failed');
    });
    if (hadFocus) retry.current?.focus({ preventScroll: true });
  };

  const openFile = (
    <a className="project-video__file" href={src} type="video/mp4" target="_blank" rel="noreferrer">
      Open the video file <FaExternalLinkAlt aria-hidden="true" />
    </a>
  );

  return (
    <figure className="project-video">
      <div
        className={`project-video__frame${stage === 'failed' ? ' project-video__frame--failed' : ''}`}
        style={{ aspectRatio: `${video.width} / ${video.height}` }}
      >
        {stage === 'poster' && (
          <button type="button" className="project-video__poster" onClick={start} aria-label={`Play ${label}`}>
            <img src={poster} width={video.width} height={video.height} alt="" loading="lazy" decoding="async" />
            <span className="project-video__play" aria-hidden="true">
              <FaPlay />
              <span>Play <span className="mono">{formatDuration(video.duration)}</span></span>
            </span>
          </button>
        )}
        {stage === 'player' && (
          <video
            key={attempt}
            ref={player}
            src={src}
            poster={poster}
            width={video.width}
            height={video.height}
            controls
            // Focusable everywhere (not only where the browser's controls make it so),
            // so focus can land here when the play button disappears.
            tabIndex={0}
            playsInline
            preload="metadata"
            aria-label={video.title}
            // Only playback the visitor asked for can be slow: a paused player
            // (reduced motion, or iOS deferring the load) is just idle.
            onPlay={watchProgress}
            onPlaying={() => setNotice((current) => (current === 'blocked' ? '' : current))}
            onPause={halted}
            onEnded={halted}
            onError={fail}
          >
            <a href={src}>Open {video.title} (MP4)</a>
          </video>
        )}
        {stage === 'failed' && (
          <div className="project-video__fallback" role="status">
            <img src={poster} width={video.width} height={video.height} alt="" loading="lazy" decoding="async" />
            <div className="project-video__fallback-body">
              <p>{problem}</p>
              <div className="project-video__actions">
                <button ref={retry} type="button" onClick={start}>
                  <FaRedo aria-hidden="true" /> Try again
                </button>
                {openFile}
              </div>
            </div>
          </div>
        )}
      </div>
      {notice && (
        <p className="project-video__notice" role="status">
          {notice === 'slow' ? 'The video is slow to load on this connection.' : 'Playback did not start. Press play on the video.'}
          {notice === 'slow' && (
            <span className="project-video__actions">
              <button type="button" onClick={start}><FaRedo aria-hidden="true" /> Try again</button>
              {openFile}
            </span>
          )}
        </p>
      )}
      <figcaption className="project-video__caption">
        <span>{video.caption}</span>
        <a className="text-link" href={video.page} target="_blank" rel="noreferrer" aria-label={`Open ${video.title} on GitHub`}>
          GitHub release <FaExternalLinkAlt aria-hidden="true" />
        </a>
      </figcaption>
    </figure>
  );
}

/**
 * renders a project's video and screenshot tabs, opening on the product itself
 * (the video, else the first screenshot); only the selected slide is in the
 * DOM, so later screenshots and the video are fetched when chosen
 * :param project: project entry with a video or several screenshots
 * :returns: gallery markup
 */
export function ProjectGallery({ project }) {
  const { video, screenshots = [] } = project;
  const [slide, setSlide] = useState(video ? 'video' : 0);
  const shotClass = `project-result-image${project.tallScreenshots ? ' vertical-project-shot' : ''}`;
  const tabs = [
    ...(video ? [{ id: 'video', label: 'Video' }] : []),
    ...screenshots.map((shot, index) => ({ id: index, label: shot.label })),
  ];

  return (
    <div className={`project-visual gallery${project.tallScreenshots ? ' gallery--tall' : ''}`}>
      <div className={`gallery-stage${slide === 'video' ? ' gallery-stage--video' : ''}`}>
        {slide === 'video' && <ProjectVideo project={project} />}
        {typeof slide === 'number' && (
          <ProjectScreenshot project={project} index={slide} imageClassName={shotClass} />
        )}
      </div>
      <div className="gallery-controls" role="group" aria-label={`${project.name} gallery`}>
        {tabs.map((tab) => (
          <button key={tab.id} type="button" aria-pressed={slide === tab.id} onClick={() => setSlide(tab.id)}>
            {tab.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * selects the visual for a featured project: a gallery for a video or several
 * screenshots, its single screenshot, or (with no screenshots) its logo
 * :param project: project entry
 * :returns: visual markup
 */
export function ProjectVisual({ project }) {
  const shots = project.screenshots ?? [];
  if (project.video || shots.length > 1) return <ProjectGallery project={project} />;
  if (shots.length) {
    return (
      <div className="project-visual production-site-visual">
        <ProjectScreenshot project={project} index={0} />
      </div>
    );
  }
  if (project.logo) {
    return (
      <div className="project-visual gallery">
        <div className="gallery-stage">
          <img src={optimizedImage(project.logo.file)} width={project.logo.width} height={project.logo.height} alt={project.logo.alt} loading="lazy" decoding="async" />
        </div>
      </div>
    );
  }
  return null;
}
