import { forwardRef, useEffect, useRef, useState } from 'react';
import VariableFontText from './VariableFontText';
import cursorVid from './assets/creative.mp4';
import nodexLibrary from './assets/nodexLibrary.webp';
import nodexRoad from './assets/nodexRoad.webp';
import powermesh from './assets/powermesh.webp';
import sage from './assets/sage.webp';
import './FeaturedWorks.css';

const prefersReducedMotion =
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// Placeholder images via picsum.photos (swap these out for real project shots).
// `span` controls layout: 'big' = full-width slide, 'half' = sits in a 2-up row.
// `photo2` slowly crossfades over `photo`; `position` is the crop anchor.
// `status` shows in place of links for work that isn't live yet.
const PROJECTS = [
  {
    seed: 'aurora',
    span: 'big',
    video: cursorVid,
    stillOffset: 1,
    name: 'humanOS',
    description: 'An AI-powered personal OS that helps people organize their goals, habits, focus, and personal growth in one unified experience.',
    link: 'https://human-os-two.vercel.app/',
    repo: 'https://github.com/gargibhardwaj24/humanOS',
  },
  {
    seed: 'powermesh',
    span: 'half',
    photo: powermesh,
    position: 'left top',
    name: 'PowerMesh',
    description: 'PowerMesh is a compute-sharing network that lets people lend spare hardware without handing over their machine. Every workload is signed, resource-limited, and approved before it runs.',
    link: 'https://powermesh-gargi-demo.onrender.com/',
    repo: 'https://github.com/kavya-jain14/POWERMESH',
  },
  {
    seed: 'sage',
    span: 'half',
    photo: sage,
    name: 'Sage',
    description: 'Sage is an AI calendar that plans your week around proven productivity methods, with an assistant that checks your schedule for conflicts and asks before it changes anything.',
    link: 'https://sage-calendar.vercel.app/',
    repo: 'https://github.com/gargibhardwaj24/Sage',
  },
  {
    seed: 'nodex',
    span: 'big',
    photo: nodexLibrary,
    photo2: nodexRoad,
    position: '28% top',
    name: 'Nodex',
    description: 'Nodex is a friendly computer science library that teaches every concept in seven ways: read it, play it, quiz it, flip it, practise it, see it move, and explore further.',
    status: 'Coming soon',
  },
  { seed: 'ember', span: 'big' },
];

function Slide({ seed, span, side = 'left', video, stillOffset = 0.5, photo, photo2, position, fit, name, description, link, repo, status, onExpand }) {
  // Bigger source for full-width slides, narrower for the 2-up row.
  const src =
    span === 'big'
      ? `https://picsum.photos/seed/${seed}/1600/900`
      : `https://picsum.photos/seed/${seed}/900/1000`;

  const videoRef = useRef(null);

  useEffect(() => {
    if (!video) return;
    const v = videoRef.current;
    if (!v) return;
    const showStill = () => {
      const end = Number.isFinite(v.duration) ? Math.max(0, v.duration - stillOffset) : 0;
      try {
        v.currentTime = end;
      } catch {
        /* metadata not ready yet */
      }
    };
    const onEnded = () => {
      v.pause();
      showStill();
    };
    v.addEventListener('loadedmetadata', showStill);
    v.addEventListener('ended', onEnded);
    if (v.readyState >= 1) showStill();
    return () => {
      v.removeEventListener('loadedmetadata', showStill);
      v.removeEventListener('ended', onEnded);
    };
  }, [video, stillOffset]);

  // Clicking a video opens it fullscreen and plays it with sound.
  const openVideo = (e) => {
    e.preventDefault();
    onExpand?.({ src: video, name });
  };

  return (
    <article
      className={`proj-slide proj-slide--${span} proj-slide--from-${side}${
        fit === 'contain' ? ' proj-slide--contain' : ''
      }${photo ? ' proj-slide--shot' : ''}`}
    >
      {video ? (
        <video
          ref={videoRef}
          src={video}
          muted
          playsInline
          preload="metadata"
          draggable="false"
          aria-label={name}
          className="proj-video"
          onClick={openVideo}
        />
      ) : (
        <>
          <img
            src={photo || src}
            alt={name || seed}
            loading="lazy"
            draggable="false"
            style={{ objectPosition: position }}
          />
          {photo2 && (
            <img
              src={photo2}
              alt=""
              loading="lazy"
              draggable="false"
              className="proj-photo2"
              style={{ objectPosition: position }}
            />
          )}
        </>
      )}

      <div className="proj-info">
        <span className="proj-line" aria-hidden="true" />
        <h3 className="proj-name">{name}</h3>
        <p className="proj-desc">{description}</p>
        <div className="proj-links">
          {link && (
            <a href={link} target="_blank" rel="noreferrer">
              Visit ↗
            </a>
          )}
          {repo && (
            <a href={repo} target="_blank" rel="noreferrer">
              GitHub ↗
            </a>
          )}
          {status && <span className="proj-status">{status}</span>}
        </div>
      </div>
    </article>
  );
}

const FeaturedWorks = forwardRef(function FeaturedWorks(_props, ref) {
  const projectsRef = useRef(null);
  const [modal, setModal] = useState(null);

  // Lock scroll + close on Escape while the fullscreen video is open.
  useEffect(() => {
    if (!modal) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setModal(null);
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [modal]);

  useEffect(() => {
    const root = projectsRef.current;
    if (!root) return;
    const slides = Array.from(root.querySelectorAll('.proj-slide'));

    if (prefersReducedMotion) {
      slides.forEach((s) => s.classList.add('is-in'));
      return;
    }

    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          e.target.classList.toggle('is-in', e.isIntersecting);
        }
      },
      { threshold: 0.15, rootMargin: '0px 0px -10% 0px' }
    );
    slides.forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, []);

  return (
    <section ref={ref} className="fw-section" id="projects" aria-label="Featured Works">
      <VariableFontText as="h2" className="fw-heading" text="Featured Works" />

      <div className="fw-projects" ref={projectsRef}>
        {/* 1 big slide */}
        <Slide {...PROJECTS[0]} side="left" onExpand={setModal} />

        {/* 2 slides adjacent, below it */}
        <div className="proj-row">
          <Slide {...PROJECTS[1]} side="left" onExpand={setModal} />
          <Slide {...PROJECTS[2]} side="right" onExpand={setModal} />
        </div>

        {/* then another 2 big slides */}
        <Slide {...PROJECTS[3]} side="right" onExpand={setModal} />
        {/* <Slide {...PROJECTS[4]} /> */}
      </div>

      {modal && (
        <div
          className="fw-modal"
          role="dialog"
          aria-modal="true"
          aria-label={modal.name}
          onClick={() => setModal(null)}
        >
          <button
            type="button"
            className="fw-modal-close"
            onClick={(e) => {
              e.stopPropagation();
              setModal(null);
            }}
            aria-label="Close video"
          >
            &times;
          </button>
          <video
            src={modal.src}
            autoPlay
            loop
            playsInline
            controls={false}
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </section>
  );
});

export default FeaturedWorks;
